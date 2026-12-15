import type { PlanInput } from '@/domain/engine'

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
  // The two-event athlete choosing running and strength with no gym: the sportive brings cycling back, and strength is bodyweight.
  'chosen-sports': chosenSports as PlanInput,
  // The novice choosing running alone, with a gym: gym access says only what strength could use, so it plans as the novice did before 1.9.0.
  'running-with-gym': runningWithGym as PlanInput,
  // The two-event athlete with a full-body Strength Focus: strength keeps its days and minutes, with a push, a pull and a press.
  'full-body': { ...(twoEvent as PlanInput), strengthFocus: 'full body' },
  // The chosen-sports athlete, with no gym, choosing full body: bodyweight full-body strength.
  'bodyweight-full-body': {
    ...(chosenSports as PlanInput),
    strengthFocus: 'full body',
  },
}
