import { v5 as uuidv5 } from 'uuid'

import {
  ACCEPTED,
  type CommandHandlers,
  type CommandOutcome,
  refused,
} from '@/domain/contexts/sync'

import type { ConsentRefusal } from '@repo/contracts'

import type { AvailabilityRefusal } from '../domain/availability'
import type { ChosenSportsRefusal } from '../domain/chosen-sports'
import type { InterruptionRefusal } from '../domain/interruption'
import { setAvailability } from './availability'
import { chooseSports } from './chosen-sports'
import { setCoachSettings } from './coach-settings'
import { answerConsent } from './consents'
import {
  addInterruption,
  changeInterruption,
  endInterruption,
  keepBesideNewer,
  removeInterruption,
} from './interruptions'
import type { Outcome } from './outcome'
import type {
  AthletesAvailability,
  AthletesChosenSports,
  AthletesCoachSettings,
  AthletesConsents,
  AthletesInterruptions,
} from './ports'

// Shown to the Athlete, who sees an Interruption as time off; each names the rule, never the Interruption's details.
type Refusal =
  | AvailabilityRefusal
  | ChosenSportsRefusal
  | ConsentRefusal
  | InterruptionRefusal

const MESSAGES: Record<Refusal, string> = {
  'hours out of range':
    'Hours a week must be between half an hour and 40, in half-hour steps.',
  'no preferred day': 'Choose at least one day you can train.',
  'listed twice': 'A day or a time of day is listed twice.',
  'day without time': 'Choose a time of day for each day you can train.',
  'double day not preferred':
    'A day with room for two sessions must be one of the days you can train.',
  'no endurance sport': 'Choose Run, Ride or both.',
  'sport listed twice': 'A sport is listed twice.',
  'ends before start': 'Time off cannot end before it starts.',
  'restriction needs medical type':
    'Only illness, injury or surgery can limit what training you do.',
  'until cleared needs medical type':
    'Only illness, injury or surgery can run until you are cleared, so give this time off an end date.',
  'ends later':
    'Ending time off cannot make it last longer; change its dates instead.',
  'ease back in needs busy': 'Only a busy period can ease back in afterwards.',
  'still possible needs non-medical type':
    'Illness, injury or surgery says what you may do through its limits instead.',
  'not found':
    "This time off isn't saved, so it can't be changed, ended or removed.",
  'already exists': 'This time off already exists.',
  'withdrawn by deleting the account':
    'Your agreement to the use of your health data ends only by deleting your account.',
}

const answer = (outcome: Outcome<Refusal>): CommandOutcome =>
  outcome.outcome === 'accepted'
    ? ACCEPTED
    : refused(outcome.reason, MESSAGES[outcome.reason])

export interface AthletesCommandPorts<Scope> {
  readonly availability: (athlete: Scope) => AthletesAvailability
  readonly chosenSports: (athlete: Scope) => AthletesChosenSports
  readonly coachSettings: (athlete: Scope) => AthletesCoachSettings
  readonly interruptions: (athlete: Scope) => AthletesInterruptions
  readonly consents: (athlete: Scope) => AthletesConsents
}

// The phone's clock may run ahead, so an answer is never dated after the server's now.
const givenAt = (createdAt: Date) =>
  new Date(Math.min(createdAt.getTime(), Date.now()))

export const athletesCommandsWith = <Scope>(
  ports: AthletesCommandPorts<Scope>
) =>
  ({
    setAvailability: async (athlete, payload) =>
      answer(await setAvailability(ports.availability(athlete), payload)),
    chooseSports: async (athlete, { sports, strengthFocus }) =>
      answer(
        await chooseSports(ports.chosenSports(athlete), sports, strengthFocus)
      ),
    setCoachSettings: async (athlete, payload) => {
      await setCoachSettings(ports.coachSettings(athlete), payload)
      return ACCEPTED
    },
    addInterruption: async (athlete, payload) =>
      answer(
        await addInterruption(ports.interruptions(athlete), {
          ...payload,
          easeBack: payload.easeBack ?? false,
          stillPossible: payload.stillPossible ?? [],
        })
      ),
    changeInterruption: async (athlete, payload, { id, late, overtakes }) =>
      answer(
        late === true
          ? await keepBesideNewer(
              ports.interruptions(athlete),
              payload,
              // From the Command's, so handling it again adds nothing twice.
              uuidv5(payload.id, id)
            )
          : await changeInterruption(
              ports.interruptions(athlete),
              payload,
              overtakes
            )
      ),
    endInterruption: async (athlete, payload) =>
      answer(await endInterruption(ports.interruptions(athlete), payload)),
    removeInterruption: async (athlete, payload) =>
      answer(await removeInterruption(ports.interruptions(athlete), payload)),
    // From builds before answerConsent: the iPhone's setting is not the Athlete's answer, so it is accepted and kept nowhere.
    setTrackingChoice: async () => ACCEPTED,
    answerConsent: async (athlete, payload, { createdAt }) =>
      answer(
        await answerConsent(
          ports.consents(athlete),
          payload,
          givenAt(createdAt)
        )
      ),
  }) satisfies CommandHandlers<Scope>
