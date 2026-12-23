import { describe, expect, it } from 'vitest'

import type { Exercise, StrengthWorkout } from '@/domain/engine'
import { canonical } from '@/domain/platform/canonical'

import {
  changesFromHevy,
  type HevySlot,
  routineOf,
  slotChanges,
  type WantedRoutine,
} from './hevy'

const SQUAT = {
  exercise: 'back-squat',
  name: 'Back squat',
  hevyTemplateId: 'D04AC939',
  sets: [
    { reps: 5, seconds: null },
    { reps: 5, seconds: null },
  ],
  eachSide: false,
  restSeconds: 180,
} as const

const SQUAT_CUE = { kind: 'reps-in-reserve', reps: 2 } as const

const workout = (weight: StrengthWorkout['exercises']): StrengthWorkout => ({
  kind: 'strength',
  date: '2026-12-15',
  sport: 'strength',
  template: 'strength-maintenance',
  minutes: 30,
  trainingLoad: 13,
  exercises: weight,
  reasons: [],
})

describe('a strength Workout as a Hevy routine', () => {
  it('names its day, and sets each set from the planned weight or the reps to leave in reserve', () => {
    const routine = routineOf(
      workout([
        { ...SQUAT, weight: { kind: 'kilograms', kilograms: 80 } },
        { ...SQUAT, weight: { kind: 'reps-in-reserve', reps: 2 } },
      ])
    )
    expect(routine.title).toBe('Tue 15 Dec · Strength maintenance')
    expect(
      routine.exercises.map(({ sets, notes }) => [sets[0], notes])
    ).toEqual([
      [
        { type: 'normal', weight_kg: 80, reps: 5, duration_seconds: null },
        'Squat deep, stand up fast.',
      ],
      [
        { type: 'normal', weight_kg: null, reps: 5, duration_seconds: null },
        'Pick a weight that leaves 2 reps in reserve. Squat deep, stand up fast.',
      ],
    ])
  })

  it('says what the Athlete lifted last time and when to add weight, for a weighted exercise', () => {
    const lifted = [
      {
        on: '2026-12-08',
        exercises: [
          {
            hevyTemplateId: SQUAT.hevyTemplateId,
            sets: [{ kind: 'working', kilograms: 80, reps: 6 }],
          },
        ],
      },
    ]
    const planned = {
      ...workout([
        { ...SQUAT, weight: SQUAT_CUE },
        { ...SQUAT, exercise: 'romanian-deadlift', weight: SQUAT_CUE },
      ]),
      minutes: 45,
    }

    expect(
      routineOf(planned, lifted).exercises.map(({ notes }) => notes)
    ).toEqual([
      'Pick a weight that leaves 2 reps in reserve. Last time, 8 Dec: 80 kg × 6. If last time left more than 2 reps, add the smallest weight step. Squat deep, stand up fast.',
      'Pick a weight that leaves 2 reps in reserve. Lower to a full stretch, stand up fast.',
    ])
  })

  it('says how hard a bodyweight exercise counted in reps should feel, and nothing on a hold', () => {
    const bodyweight = (
      exercise: string,
      set: { reps: number; seconds: null } | { reps: null; seconds: number },
      more: Partial<Exercise> = {}
    ): Exercise => ({
      ...SQUAT,
      exercise,
      sets: [set],
      weight: null,
      ...more,
    })
    const notes = (minutes: number) =>
      routineOf({
        ...workout([
          bodyweight(
            'bulgarian-split-squat',
            { reps: 10, seconds: null },
            { eachSide: true }
          ),
          bodyweight('push-up', { reps: 20, seconds: null }),
          bodyweight('jump-squat', { reps: 8, seconds: null }),
          bodyweight('plank', { reps: null, seconds: 40 }),
          // One of the Athlete's own, which TrainWise cannot say how to do.
          bodyweight(
            'hevy:pull-up',
            { reps: 8, seconds: null },
            { sizedFrom: 'inverted-row' }
          ),
        ]),
        minutes,
      }).exercises.map((each) => each.notes)

    expect(notes(45)).toEqual([
      'Each side. Leave 2 reps in reserve. Squat deep, stand up fast. Too easy? Do up to 15 reps, then lower slowly.',
      'Leave 2 reps in reserve. Chest right down, push up fast. Too easy? Lower slowly.',
      'Stop when your jumps get lower.',
      null,
      'Leave 2 reps in reserve. Too easy? Do up to 15 reps, then lower slowly.',
    ])
    // The shorter session is there to do less, so it never asks for more.
    expect(notes(30).join(' ')).not.toContain('Too easy?')
  })
})

const wanted = (key: string, title = key): WantedRoutine => {
  const routine = { title, notes: '', exercises: [] }
  return {
    key,
    date: key.slice(0, 10),
    routine,
    content: canonical(routine),
  }
}

const slot = (at: number, content: string | null): HevySlot => ({
  slot: at,
  routineId: `routine-${at}`,
  folderId: 1,
  content,
})

describe('which Hevy routines to send', () => {
  it('sends only what changed, and makes no routine just to hold nothing', () => {
    const first = wanted('2026-12-15/strength-0')
    const sent = { status: 'sent' as const, failure: null, eventId: null }
    expect(
      slotChanges(
        [first],
        [slot(0, first.content)],
        [{ ...sent, key: first.key, date: first.date, content: first.content }]
      )
    ).toEqual([])
    // The second session left the plan, so its routine rests.
    expect(
      slotChanges(
        [],
        [slot(0, first.content), slot(1, wanted('old').content)],
        []
      ).map((change) => [change.slot, change.routine.title])
    ).toEqual([
      [0, 'TrainWise: nothing planned'],
      [1, 'TrainWise: nothing planned'],
    ])
  })
})

describe('a routine already in Hevy when TrainWise words a cue anew', () => {
  const routine = routineOf(
    workout([{ ...SQUAT, weight: { kind: 'reps-in-reserve', reps: 2 } }])
  )
  const reworded = {
    ...routine,
    exercises: routine.exercises.map((each) => ({
      ...each,
      notes: 'As an older TrainWise worded it.',
    })),
  }
  const want = {
    ...wanted('2026-12-15/strength-0'),
    routine,
    content: canonical(routine),
  }
  const delivery = {
    key: want.key,
    date: want.date,
    status: 'sent' as const,
    failure: null,
    eventId: null,
    content: null,
  }

  it('is left as it is, so nothing the Athlete changed on it in Hevy is undone', () => {
    expect(
      slotChanges([want], [slot(0, canonical(reworded))], [delivery])
    ).toEqual([])
  })

  it('is sent again, with the new cues, once its session changes', () => {
    const lighter = {
      ...reworded,
      exercises: reworded.exercises.map((each) => ({
        ...each,
        sets: each.sets.slice(1),
      })),
    }
    expect(
      slotChanges([want], [slot(0, canonical(lighter))], [delivery]).map(
        (change) => change.routine
      )
    ).toEqual([routine])
  })
})

describe("Hevy's workout events as Activities", () => {
  it('keeps the newest change of each workout and removes one deleted or never finished', () => {
    const at = (start: string, end: string | null, title = 'Legs') => ({
      type: 'updated' as const,
      workout: {
        id: 'a',
        title,
        start_time: start,
        end_time: end,
        exercises: [],
      },
    })
    const { store, remove } = changesFromHevy(
      [
        at('2026-12-15T17:00:00Z', '2026-12-15T17:40:00Z', 'Legs, renamed'),
        at('2026-12-15T17:00:00Z', '2026-12-15T17:30:00Z'),
        { type: 'deleted', id: 'b' },
        {
          ...at('2026-12-16T07:00:00Z', null),
          workout: {
            id: 'c',
            title: null,
            start_time: null,
            end_time: null,
            exercises: [],
          },
        },
      ],
      'Pacific/Auckland'
    )
    expect(store).toMatchObject([
      {
        providerActivityId: 'a',
        sport: 'strength',
        name: 'Legs, renamed',
        durationSeconds: 2400,
        startedOn: '2026-12-16',
      },
    ])
    expect(remove).toEqual(['b', 'c'])
  })

  it("keeps each exercise's sets with the reps and weight done, warm-ups told apart", () => {
    const set = (
      type: string,
      weight_kg: number | null,
      reps: number | null
    ) => ({
      type,
      weight_kg,
      reps,
      duration_seconds: null,
      distance_meters: null,
    })
    const { store } = changesFromHevy(
      [
        {
          type: 'updated',
          workout: {
            id: 'a',
            title: 'Legs',
            start_time: '2026-12-15T17:00:00Z',
            end_time: '2026-12-15T17:40:00Z',
            exercises: [
              {
                title: 'Squat (Barbell)',
                exercise_template_id: 'D04AC939',
                sets: [
                  set('warmup', 40, 10),
                  set('normal', 80, 5),
                  set('dropset', 60, 8),
                ],
              },
              {
                title: 'Plank',
                exercise_template_id: null,
                sets: [{ ...set('normal', null, null), duration_seconds: 60 }],
              },
            ],
          },
        },
      ],
      null
    )
    expect(store[0]?.exercises).toEqual([
      {
        name: 'Squat (Barbell)',
        hevyTemplateId: 'D04AC939',
        sets: [
          {
            kind: 'warm-up',
            reps: 10,
            kilograms: 40,
            seconds: null,
            meters: null,
          },
          {
            kind: 'working',
            reps: 5,
            kilograms: 80,
            seconds: null,
            meters: null,
          },
          { kind: 'drop', reps: 8, kilograms: 60, seconds: null, meters: null },
        ],
      },
      {
        name: 'Plank',
        hevyTemplateId: null,
        sets: [
          {
            kind: 'working',
            reps: null,
            kilograms: null,
            seconds: 60,
            meters: null,
          },
        ],
      },
    ])
  })
})
