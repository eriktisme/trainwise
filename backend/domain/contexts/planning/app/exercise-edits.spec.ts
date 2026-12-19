import { describe, expect, it } from 'vitest'

import { type PlanInput, planSeason, type SeasonPlan } from '@/domain/engine'
import { SCENARIOS } from '@/domain/engine/golden/scenarios'

import { NO_DECLINES } from '@/tests/declines'

import type { ExerciseChange } from '../domain/exercise-changes'
import type { SeasonPlanVersion } from '../domain/season-plan'
import {
  changeWorkoutExercises,
  type ExerciseEditPorts,
} from './exercise-edits'

// Its first Wednesday holds strength with a gym: a back squat, Romanian deadlift, split squat, calf raise and plank.
const PLANNED = SCENARIOS['two-event'] as PlanInput
const STRENGTH = '2027-01-06/strength-0'
const LATER = '2027-01-20/strength-0'
const LEG_PRESS = {
  hevyTemplateId: 'C7973E0E',
  title: 'Leg Press (Machine)',
  type: 'weight_reps',
  primaryMuscleGroup: 'quadriceps',
  equipment: 'machine',
}

const AS_PLANNED = [
  'back-squat',
  'romanian-deadlift',
  'split-squat',
  'calf-raise',
  'plank',
].map((from) => ({ from, to: null, sets: null, each: null }))

const editing = (at: number, edit: object) =>
  AS_PLANNED.map((each, i) => (i === at ? { ...each, ...edit } : each))

const inMemory = ({
  today = '2027-01-04',
  done = false,
  hevy = true,
  plan = planSeason(PLANNED),
}: {
  today?: string
  done?: boolean
  hevy?: boolean
  plan?: SeasonPlan
} = {}) => {
  const version: SeasonPlanVersion = {
    id: 'first',
    basedOnId: null,
    engineVersion: plan.engineVersion,
    input: PLANNED,
    plan,
    draftedAt: new Date(0),
  }
  const saved = new Map<string, ExerciseChange>()
  const sent = { deliveries: 0 }
  const ports: ExerciseEditPorts = {
    inputFor: async () => PLANNED,
    now: () => new Date(`${today}T08:00:00Z`),
    today: async () => today,
    todayDone: async () => done,
    setHoursPerWeek: async () => {},
    takeDayOutOfInterruption: async () => {},
    seasonPlans: {
      lock: async () => {},
      ...NO_DECLINES,
      find: async () => version,
      current: async () => version,
      newest: async () => version,
      add: async () => {},
      approve: async () => {},
    },
    proposals: {
      find: async () => null,
      add: async () => {},
      waiting: async () => [],
      answer: async () => {},
    },
    exerciseChanges: {
      list: async () => [...saved.values()],
      save: async (change) => {
        saved.set(change.workoutId, change)
      },
      remove: async (id) => {
        saved.delete(id)
      },
    },
    listed: async (ids) =>
      ids.includes(LEG_PRESS.hevyTemplateId) ? [LEG_PRESS] : [],
    hevyConnected: async () => hevy,
    deliver: async () => {
      sent.deliveries += 1
    },
    // Keys stand in for IDs, so a test names a Workout by its day and place.
    idOf: (key) => key,
  }
  return { ports, saved, sent }
}

const change = (
  ports: ExerciseEditPorts,
  exercises: readonly object[],
  workoutId = STRENGTH
) =>
  changeWorkoutExercises(
    ports,
    { workoutId, exercises: exercises as never },
    new Date('2027-01-04T08:00:00Z')
  )

describe('changing a strength Workout by hand', () => {
  it('applies a swap at once, sized by the engine, and sends it to Hevy', async () => {
    const { ports, saved, sent } = inMemory()

    expect(await change(ports, editing(0, { to: 'C7973E0E' }))).toEqual({
      status: 'accepted',
    })
    expect(saved.get(STRENGTH)?.changed[0]).toMatchObject({
      exercise: 'hevy:C7973E0E',
      name: 'Leg Press (Machine)',
      hevyTemplateId: 'C7973E0E',
      sizedFrom: 'back-squat',
    })
    expect(sent.deliveries).toBe(1)
  })

  it('undoes the change once every Exercise is as planned again', async () => {
    const { ports, saved } = inMemory()
    await change(ports, editing(0, { sets: 4 }))

    await change(ports, AS_PLANNED)

    expect(saved.size).toBe(0)
  })

  it.each([
    ['without Hevy', { hevy: false }, STRENGTH, 'hevy not connected'],
    [
      'once it is done',
      { today: '2027-01-06', done: true },
      STRENGTH,
      'workout done',
    ],
    ['after next week', {}, LATER, 'workout too far ahead'],
  ])('refuses a change %s', async (_, setting, workoutId, reason) => {
    const { ports } = inMemory(setting)

    expect(
      await change(ports, editing(0, { sets: 4 }), workoutId)
    ).toMatchObject({ status: 'refused', reason })
  })

  it('refuses more load than the Week’s limit allows, never less', async () => {
    const plan = planSeason(PLANNED)
    const full: SeasonPlan = {
      ...plan,
      phases: plan.phases.map((phase, p) => ({
        ...phase,
        weeks: phase.weeks.map((week, w) =>
          p === 0 && w === 0 ? { ...week, ceiling: week.trainingLoad } : week
        ),
      })),
    }
    const { ports } = inMemory({ plan: full })

    expect(await change(ports, editing(0, { sets: 4 }))).toMatchObject({
      status: 'refused',
      reason: 'week load limit',
    })
    expect(await change(ports, editing(0, { sets: 2 }))).toEqual({
      status: 'accepted',
    })
  })
})
