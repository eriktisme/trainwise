import type { PlannedExercise } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { exerciseLines, exerciseRows } from './workout'

const exercise: PlannedExercise = {
  exercise: 'back-squat',
  sets: 3,
  reps: 6,
  seconds: null,
  eachSide: false,
  restSeconds: 180,
  kilograms: null,
  repsInReserve: 2,
}

describe("a strength Workout's exercises", () => {
  it('reads each with the weight or the reps to leave in reserve', () => {
    const lines = exerciseLines([
      exercise,
      {
        ...exercise,
        exercise: 'split-squat',
        reps: 8,
        eachSide: true,
        restSeconds: 90,
        kilograms: 22.5,
        repsInReserve: null,
      },
      {
        ...exercise,
        exercise: 'plank',
        reps: null,
        seconds: 40,
        restSeconds: 60,
        repsInReserve: null,
      },
      { ...exercise, exercise: 'leg-press', reps: null, restSeconds: 0 },
    ])

    expect(lines.map((line) => line.replaceAll(' ', ' '))).toEqual([
      'Back squat · 3 × 6 · 2 reps in reserve · rest 3 min',
      'Split squat · 3 × 8 each side · 22.5 kg · rest 90 s',
      'Plank · 3 × 40 s · rest 1 min',
      'Leg press · 3 sets · 2 reps in reserve',
    ])
    // A wrapped line never parts a number from its unit.
    for (const line of lines) expect(line).not.toMatch(/\d (min|s|kg)\b/)
  })

  it('says how hard a bodyweight exercise counted in reps should feel, and nothing on a hold', () => {
    const bodyweight = { ...exercise, repsInReserve: null }

    expect(
      exerciseRows([
        { ...bodyweight, exercise: 'push-up', reps: 10 },
        { ...bodyweight, exercise: 'jump-squat', reps: 8 },
        { ...bodyweight, exercise: 'plank', reps: null, seconds: 40 },
      ]).map(({ load }) => load)
    ).toEqual([
      'leave 2 reps in reserve',
      'stop when your jumps get lower',
      null,
    ])
  })

  it('names a bodyweight exercise as a person writes it, its hyphen kept', () => {
    const names = exerciseRows(
      ['push-up', 'single-leg-glute-bridge'].map((name) => ({
        ...exercise,
        exercise: name,
      }))
    ).map(({ name }) => name)

    for (const name of names) expect(name).toMatch(/^(Push-up|Single-leg )/)
  })

  it('names one from the Hevy list by its title, which its key spells out for a build without the name', () => {
    const hevy = { ...exercise, exercise: 'Leg-Press-(Machine)' }

    expect(
      exerciseRows([
        { ...hevy, name: 'Leg Press (Machine)' },
        { ...hevy, exercise: 'T-Bar-Row', name: 'T-Bar Row' },
        hevy,
      ]).map(({ name }) => name)
    ).toEqual(['Leg Press (Machine)', 'T-Bar Row', 'Leg Press (Machine)'])
  })

  it('keys each apart, even when an exercise comes twice', () => {
    const rows = exerciseRows([exercise, exercise])

    expect(new Set(rows.map(({ key }) => key)).size).toBe(2)
  })
})
