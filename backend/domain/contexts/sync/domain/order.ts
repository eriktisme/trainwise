import type { CommandName, CommandPayload } from '@repo/contracts'

/** What a Command changes, named so two Commands about the same thing name it the same, such as `goal event:{id}`. */
export type Part = string

export const AVAILABILITY_PART: Part = 'availability'

export const interruptionPart = (id: string): Part => `interruption:${id}`

/** A Command by its name with its payload. */
export type Named = {
  readonly [N in CommandName]: {
    readonly name: N
    readonly payload: CommandPayload<N>
  }
}[CommandName]

/**
 * How a Command from one phone stands to those of the Athlete's others:
 *
 * - `adds`: it only adds, or answers what stays answered, so order changes nothing.
 * - `own rule`: its handler refuses one the plan or the Check-in moved past.
 * - `parts`: the newest change of each part wins, so a late one changes
 *   nothing, except what `whenLate` still makes of it.
 */
type Order<N extends CommandName> =
  | 'adds'
  | 'own rule'
  | {
      readonly parts: (payload: CommandPayload<N>) => readonly Part[]
      readonly whenLate?: (
        payload: CommandPayload<N>,
        isLate: (part: Part) => boolean
      ) => Named | undefined
    }

const goalEvent = ({ id }: { readonly id: string }) => [`goal event:${id}`]

const interruption = ({ id }: { readonly id: string }) => [interruptionPart(id)]

const conversation = ({ id }: { readonly id: string }) => [`conversation:${id}`]

const coachSetting = (name: string): Part => `coach setting:${name}`

const wellness = (
  provider: string,
  { day, measure }: { readonly day: string; readonly measure: string }
): Part => `wellness:${provider}:${day}:${measure}`

/** Type-check fails until a new Command says here what a late one does. */
const ORDER: { readonly [N in CommandName]: Order<N> } = {
  noop: 'adds',
  addGoalEvent: 'adds',
  changeGoalEvent: { parts: goalEvent },
  removeGoalEvent: { parts: goalEvent },
  setAvailability: { parts: () => [AVAILABILITY_PART] },
  chooseSports: { parts: () => ['chosen sports'] },
  addInterruption: 'adds',
  changeInterruption: {
    parts: interruption,
    // An illness, injury or surgery may ask for more rest than the newer change, so its handler decides.
    whenLate: (payload) =>
      ['illness', 'injury', 'surgery'].includes(payload.type)
        ? { name: 'changeInterruption', payload }
        : undefined,
  },
  endInterruption: { parts: interruption },
  removeInterruption: { parts: interruption },
  draftSeasonPlan: 'adds',
  approveSeasonPlan: 'own rule',
  declineSeasonPlan: 'own rule',
  explainActivity: { parts: ({ activityId }) => [`match:${activityId}`] },
  rateEffort: { parts: ({ activityId }) => [`effort:${activityId}`] },
  hideBests: {
    // Rounded, since a Provider's distance comes with a rest, such as 21097.50000001.
    parts: ({ activityId, measure }) => [
      `bests:${activityId}:${measure === undefined ? 'all' : Math.round(measure)}`,
    ],
  },
  answerActivityQuestion: {
    parts: ({ activityId }) => [`question:${activityId}`],
    // Pain is always passed on, whatever became of the answer.
    whenLate: (answered) =>
      answered.answer === 'it-hurt'
        ? { name: 'reportPain', payload: answered.pain }
        : undefined,
  },
  approveProposal: 'own rule',
  declineProposal: 'own rule',
  draftTestProposal: 'adds',
  planTestWorkoutToday: 'adds',
  judgeTestWeek: 'adds',
  raceTestGoalEvent: 'adds',
  seedTestSeason: 'adds',
  chooseWorkoutOption: 'adds',
  applyWorkoutOption: {
    parts: ({ workoutId, swapWith }) =>
      [workoutId, ...(swapWith === null ? [] : [swapWith])].map(
        (id) => `workout:${id}`
      ),
  },
  undoWorkoutChange: 'own rule',
  changeWorkoutExercises: {
    parts: ({ workoutId }) => [`exercises:${workoutId}`],
  },
  markExercise: {
    parts: ({ hevyTemplateId }) => [`exercise mark:${hevyTemplateId}`],
  },
  proposeScenario: 'adds',
  reportPain: 'adds',
  recordCheckIn: 'own rule',
  approveThresholdProposal: 'own rule',
  declineThresholdProposal: 'own rule',
  // Each setting is a part of its own, so two phones that changed different ones both keep theirs.
  setCoachSettings: {
    parts: (settings) =>
      Object.entries(settings).flatMap(([name, value]) =>
        value === undefined ? [] : [coachSetting(name)]
      ),
    whenLate: (settings, isLate) => ({
      name: 'setCoachSettings',
      payload: Object.fromEntries(
        Object.entries(settings).filter(([name]) => !isLate(coachSetting(name)))
      ),
    }),
  },
  recordWellness: {
    parts: ({ provider, values }) =>
      values.map((value) => wellness(provider, value)),
    whenLate: ({ provider, values }, isLate) => {
      const newest = values.filter(
        (value) => !isLate(wellness(provider, value))
      )
      return newest.length === 0
        ? undefined
        : { name: 'recordWellness', payload: { provider, values: newest } }
    },
  },
  setTrackingChoice: 'adds',
  answerConsent: { parts: ({ consent }) => [`consent:${consent}`] },
  dismissInsight: 'adds',
  pinConversation: { parts: conversation },
  unpinConversation: { parts: conversation },
  archiveConversation: { parts: conversation },
  unarchiveConversation: { parts: conversation },
  // What the Athlete deleted stays deleted, even when another phone wrote in it since.
  deleteConversation: 'adds',
  readWorkoutReview: 'adds',
  dismissWorkoutReview: 'adds',
}

// The name picks the entry, so its functions and the payload belong together.
const partsOrder = ({ name }: Named) => {
  const order = ORDER[name]
  return typeof order === 'string'
    ? undefined
    : (order as Exclude<Order<CommandName>, string>)
}

/** What the Command changes whose newest change wins; none when its order does not matter or its handler sees to it. */
export const partsOf = (command: Named): readonly Part[] =>
  partsOrder(command)?.parts(command.payload) ?? []

/** What is still to do of a Command some or all of whose parts another phone changed later, or undefined for nothing. */
export const leftOfLate = (
  command: Named,
  isLate: (part: Part) => boolean
): Named | undefined => partsOrder(command)?.whenLate?.(command.payload, isLate)

/** The phone a request comes from, and its clock as it sent the request; an older app leaves that out. */
export interface Sender {
  /** The sign-in the request was made with, which each phone has its own of. */
  readonly phone: string
  readonly sentAt?: Date
}

/**
 * When the Athlete made a change by the server's clock: the phone's, put
 * right by how far it was off when it sent the change, and never after the
 * change arrived, so no clock can put a change ahead of those still to come.
 */
export const madeAt = (
  createdAt: Date,
  sentAt: Date | undefined,
  receivedAt: Date
): Date => {
  const behind =
    sentAt === undefined ? 0 : receivedAt.getTime() - sentAt.getTime()
  return new Date(Math.min(createdAt.getTime() + behind, receivedAt.getTime()))
}
