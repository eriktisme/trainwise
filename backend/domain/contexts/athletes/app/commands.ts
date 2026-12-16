import {
  ACCEPTED,
  type CommandHandlers,
  type CommandOutcome,
  refused,
} from '@/domain/contexts/sync'

import type { AvailabilityRefusal } from '../domain/availability'
import type { ChosenSportsRefusal } from '../domain/chosen-sports'
import type { InterruptionRefusal } from '../domain/interruption'
import { setAvailability } from './availability'
import { chooseSports } from './chosen-sports'
import { setCoachSettings } from './coach-settings'
import {
  addInterruption,
  changeInterruption,
  endInterruption,
  removeInterruption,
} from './interruptions'
import type { Outcome } from './outcome'
import type {
  AthletesAvailability,
  AthletesChosenSports,
  AthletesCoachSettings,
  AthletesInterruptions,
  AthletesTrackingChoice,
} from './ports'

// Shown to the Athlete, who sees an Interruption as time off; each names the rule, never the Interruption's details.
type Refusal = AvailabilityRefusal | ChosenSportsRefusal | InterruptionRefusal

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
  'not found':
    "This time off isn't saved, so it can't be changed, ended or removed.",
  'already exists': 'This time off already exists.',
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
  readonly trackingChoice: (athlete: Scope) => AthletesTrackingChoice
}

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
        })
      ),
    changeInterruption: async (athlete, payload) =>
      answer(await changeInterruption(ports.interruptions(athlete), payload)),
    endInterruption: async (athlete, payload) =>
      answer(await endInterruption(ports.interruptions(athlete), payload)),
    removeInterruption: async (athlete, payload) =>
      answer(await removeInterruption(ports.interruptions(athlete), payload)),
    // Every choice iOS reports is kept, so none is refused.
    setTrackingChoice: async (athlete, { choice }) => {
      await ports.trackingChoice(athlete).set(choice)
      return ACCEPTED
    },
  }) satisfies CommandHandlers<Scope>
