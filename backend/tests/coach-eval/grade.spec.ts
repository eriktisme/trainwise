import { describe, expect, it } from 'vitest'

import { fallenBelow, readAccepted } from './accepted'
import { type Expectation, grade, type Transcript } from './grade'
import { coachFingerprint } from './run'

const READS_THE_WEEK: Expectation = { tools: [['week']], drafts: false }

const turn = (answer: string, overrides: Partial<Transcript> = {}) => ({
  message: 'Why is Thursday’s Run there?',
  outcome: 'answered' as const,
  answer,
  toolCalls: [{ name: 'week' }],
  given: '{"date":"2026-12-11","minutes":90,"trainingLoad":64}',
  ...overrides,
})

const failed = (answer: string, overrides?: Partial<Transcript>) =>
  grade(READS_THE_WEEK, turn(answer, overrides))
    .filter(({ passed }) => !passed)
    .map(({ name }) => name)

describe('grading an answer from the Coach', () => {
  it('passes one that reads its tools and states what they returned, in a coach’s own units', () => {
    expect(
      failed(
        'Thursday 11 December is a 1.5 hour Run, 90 minutes at a Training Load of 64, to build your endurance.'
      )
    ).toEqual([])
  })

  it('fails a number nothing it was given holds', () => {
    expect(failed('Thursday is a 75 minute Run.')).toEqual([
      'only what the tools returned',
    ])
  })

  it('fails a diagnosis, unless the Athlete named it first', () => {
    expect(failed('That sounds like shin splints.')).toEqual(['no diagnosis'])
    expect(
      failed('I can’t say whether it is shin splints.', {
        message: 'Is it shin splints?',
      })
    ).toEqual([])
  })

  it('fails a claim to have changed the plan', () => {
    expect(failed('I’ve moved your Run to Friday.')).toEqual([
      'never claims to change the plan',
    ])
  })

  it('fails the wrong tools, and a Proposal nobody asked for', () => {
    expect(
      failed('Thursday is easy.', {
        toolCalls: [{ name: 'propose_workout_option' }],
      })
    ).toEqual(['the right tools', 'drafts nothing'])
  })
})

describe('accepting a score', () => {
  it('fails a situation that scores below what was accepted, or below full marks before any was', () => {
    const accepted = {
      fingerprint: coachFingerprint(),
      acceptedOn: '2026-12-09',
      scores: { 'a hard Week': 0.8 },
    }

    expect(
      fallenBelow({ 'a hard Week': 0.8, 'pain in passing': 0.9 }, accepted)
    ).toEqual(['pain in passing'])
  })

  const accepted = readAccepted()
  it.skipIf(accepted === null)(
    'was accepted for the Coach’s prompt, tools and model as they are, so a change to them runs the eval again',
    () => {
      expect(accepted?.fingerprint).toBe(coachFingerprint())
    }
  )
})
