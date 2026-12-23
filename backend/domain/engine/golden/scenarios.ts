import { addDays, type PlanInput } from '@/domain/engine'

import aEventsAWeekApart from './inputs/a-events-a-week-apart.json'
import aThenB from './inputs/a-then-b.json'
import bBeforeA from './inputs/b-before-a.json'
import chosenSports from './inputs/chosen-sports.json'
import novice from './inputs/novice.json'
import runningWithGym from './inputs/running-with-gym.json'
import timeCrunched from './inputs/time-crunched.json'
import twoAEvents from './inputs/two-a-events.json'
import twoEvent from './inputs/two-event.json'

/*
 * The Synthetic Athletes' seasons as the engine sees them, frozen as data:
 * their bodies became Thresholds and Zones, a simulated month their recent
 * Training Load, and each has the Goal Events, Availability and Interruptions
 * its roster entry describes. All of it is made up. Frozen, so a change to the
 * simulator never changes a golden plan; only an engine change does.
 */
export const SCENARIOS: Readonly<Record<string, PlanInput>> = {
  // A 10 km race (A) and a 180 km sportive (B) ten weeks apart, gym once, two weeks off ill.
  'two-event': twoEvent as PlanInput,
  // A first half marathon on 3.5 hours a week, with a week's holiday.
  novice: novice as PlanInput,
  // Little and changing time, a 100 km sportive (B) and a 10 km race (C), and a sore foot that rules out running.
  'time-crunched': timeCrunched as PlanInput,
  // The two-event athlete aiming at a marathon and a 200 km ride eleven days later, both A.
  'two-a-events': twoAEvents as PlanInput,
  // The same marathon and ride a week apart, both A: in different Sports, so the ride is raced in the marathon's first recovery Week.
  'a-events-a-week-apart': aEventsAWeekApart as PlanInput,
  // The same marathon (A) and the ride as a B two weeks later: the marathon keeps its whole recovery, and the ride is raced in its second Week.
  'a-then-b': aThenB as PlanInput,
  // A half marathon (B) two weeks before the marathon (A): the marathon keeps its whole taper, and the half is raced in its first Week.
  'b-before-a': bBeforeA as PlanInput,
  // The two-event athlete choosing running and strength with no gym: the sportive brings cycling back, and strength is bodyweight.
  'chosen-sports': chosenSports as PlanInput,
  // The novice choosing running alone, with a gym: gym access says only what strength could use, so it plans as the novice did before 1.9.0.
  'running-with-gym': runningWithGym as PlanInput,
  // The novice with six hours over five days and no holiday: one Sport, so each loading Week of Build holds its threshold and its VO2max session.
  'one-sport': {
    ...(novice as PlanInput),
    interruptions: [],
    availability: {
      hoursPerWeek: 6,
      preferredDays: (
        ['tuesday', 'wednesday', 'thursday', 'saturday', 'sunday'] as const
      ).map((day) => ({ day, times: ['evening'] })),
      doubleDays: [],
      gymAccess: false,
    },
  },
  // The two-event athlete with a full-body Strength Focus: strength keeps its days and minutes, with a push, a pull and a press.
  'full-body': { ...(twoEvent as PlanInput), strengthFocus: 'full body' },
  // The time-crunched athlete choosing every Sport and mobility: short mobility on rest and easy days where their hours leave room, and none under the sore foot's Restriction.
  mobility: {
    ...(timeCrunched as PlanInput),
    sports: ['running', 'cycling', 'strength', 'mobility'],
  },
  // The two-event athlete liking the leg press from their Hevy list and avoiding the Romanian deadlift and the plank: the leg press takes the back squat's place, and the closest Exercises they do not avoid take the others'.
  'exercise-preferences': {
    ...(twoEvent as PlanInput),
    exercisePreferences: {
      liked: [
        {
          hevyTemplateId: 'C7973E0E',
          title: 'Leg Press (Machine)',
          type: 'weight_reps',
          primaryMuscleGroup: 'quadriceps',
          equipment: 'machine',
        },
      ],
      avoided: [
        {
          hevyTemplateId: '2B4B7310',
          title: 'Romanian Deadlift (Barbell)',
          type: 'weight_reps',
          primaryMuscleGroup: 'hamstrings',
          equipment: 'barbell',
        },
        {
          hevyTemplateId: 'C6C9B8A0',
          title: 'Plank',
          type: 'duration',
          primaryMuscleGroup: 'abdominals',
          equipment: 'none',
        },
      ],
    },
  },
  // The two-event athlete's bike in for repair from a Saturday to the Sunday a week later, running still possible: no rides, running grows only 10% over its busiest Week, hard and long runs and strength stay, and Wednesday is still a double day.
  'bike-out': {
    ...(twoEvent as PlanInput),
    interruptions: [
      ...(twoEvent as PlanInput).interruptions,
      {
        id: '0193a5d0-0000-7000-8000-000000000021',
        type: 'gear',
        startsOn: '2027-02-06',
        endsOn: '2027-02-14',
        restriction: null,
        stillPossible: ['running'],
      },
    ],
  },
  // The two-event athlete travelling for a Week in Build with their running shoes: running only, one session a day, and no restart after it.
  'travel-running': {
    ...(twoEvent as PlanInput),
    interruptions: [
      ...(twoEvent as PlanInput).interruptions,
      {
        id: '0193a5d0-0000-7000-8000-000000000022',
        type: 'travel',
        startsOn: '2027-04-19',
        endsOn: '2027-04-25',
        restriction: null,
        stillPossible: ['running'],
      },
    ],
  },
  // The marathon (A) and ride (B) athlete who rides 4 hours every Saturday already: the long ride starts from there and grows towards the ride, within the Week's hours and load.
  'long-rider': {
    ...(aThenB as PlanInput),
    recentRides: [1, 2, 3, 4].map((week) => ({
      on: addDays(aThenB.startsOn, 5 - week * 7),
      minutes: 240,
    })),
  },
  // The chosen-sports athlete, with no gym, choosing full body: bodyweight full-body strength.
  'bodyweight-full-body': {
    ...(chosenSports as PlanInput),
    strengthFocus: 'full body',
  },
}
