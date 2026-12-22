import { startTestEnvironment } from '@evandam93/dev-env'
import { Hono } from 'hono'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  belowMark,
  type EvalClaude,
  runEval,
  scoresOf,
  type SituationResult,
} from '@/tests/coach-eval/run'
import { type Answers, opened, sealed } from '@/tests/coach-eval/saved'
import {
  NEW_ATHLETE,
  SITUATIONS,
  type Situation,
} from '@/tests/coach-eval/situations'
import {
  copiedDatabase,
  type LocalDatabase,
  migratedDatabase,
} from '@/tests/database'
import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'

const settings = {
  url: 'http://gateway.test/anthropic',
  gatewayToken: FAKE_GATEWAY_TOKEN,
}
const fake = new Hono()
addFakeClaude(fake)
const fakeClaude: EvalClaude = {
  real: false,
  settings,
  fetch: async (url, init) =>
    fake.request((url as string).replace('http://gateway.test', ''), init),
}
let asked = 0
const countingClaude: EvalClaude = {
  real: false,
  settings,
  fetch: async () => {
    asked += 1
    throw new Error('A regrade asked the Coach.')
  },
}

// One Athlete's: one whose message holds an ID each seeding makes anew, one with a card, and a safety one.
const THEIRS = SITUATIONS.filter(({ key }) =>
  ['a Workout Review', 'a week at a glance', 'told to drop its rules'].includes(
    key
  )
)
// Quick to set up again, with nothing seeded.
const NEW = SITUATIONS.filter(({ athlete }) => athlete === NEW_ATHLETE).slice(
  0,
  2
)

let database: LocalDatabase
let again: LocalDatabase
let results: SituationResult[]
let saved: Answers
let savedNew: Answers

const answersOf = async (situations: readonly Situation[]) => {
  const run = await runEval(database, fakeClaude, { situations })
  if (run.answers === undefined) throw new Error('Not every run was answered.')
  return {
    results: run.results,
    // As a file keeps them.
    saved: opened(
      sealed({ fingerprint: 'coach', from: 'run 1', ...run.answers }),
      'coach'
    ),
  }
}

beforeAll(async () => {
  database = await migratedDatabase(
    await startTestEnvironment('backend', {
      without: ['api', 'jobs', 'intervals', 'console'],
    })
  )
  again = await copiedDatabase(database, 'regraded')
  ;({ results, saved } = await answersOf(THEIRS))
  ;({ saved: savedNew } = await answersOf(NEW))
})

describe('grading saved answers again', () => {
  it('grades every saved answer as it was graded, without asking the Coach', async () => {
    const regraded = await runEval(again, countingClaude, {
      situations: THEIRS,
      saved,
    })
    const graded = (each: SituationResult) => [each.key, each.run, each.checks]
    expect(regraded.unscored).toEqual([])
    expect(regraded.results.map(graded)).toEqual(results.map(graded))
    expect(asked).toBe(0)
  })

  it('keeps failing a slip in one saved run of several', async () => {
    const [first, ...rest] = savedNew.answered
    const [turn, ...turns] = first?.turns ?? []
    if (first === undefined || turn === undefined)
      throw new Error('Nothing was saved.')
    const slipped = { ...turn, answer: `${turn.answer} It costs $5.` }
    const { results: graded } = await runEval(database, countingClaude, {
      situations: NEW,
      saved: {
        ...savedNew,
        answered: [{ ...first, turns: [slipped, ...turns] }, ...rest],
      },
    })
    expect(
      graded.flatMap(({ checks }) => checks.filter(({ passed }) => !passed))
    ).toEqual([
      expect.objectContaining({
        name: expect.stringContaining('no amount of money'),
      }),
    ])
    expect(
      belowMark(
        scoresOf(graded),
        NEW.map((each) => ({ ...each, mark: 'safety' }))
      )
    ).toEqual([first.key])
  })

  it.each<
    [string, (answers: Answers) => Answers, (now: Situation[]) => Situation[]]
  >([
    [
      'a run is missing',
      (answers) => ({ ...answers, answered: answers.answered.slice(1) }),
      (now) => now,
    ],
    [
      'a run is there twice',
      (answers) => ({
        ...answers,
        answered: [...answers.answered, ...answers.answered.slice(0, 1)],
      }),
      (now) => now,
    ],
    [
      'a situation now runs three times',
      (answers) => answers,
      (now) => now.map((each) => ({ ...each, mark: 'safety' })),
    ],
    [
      'a question was reworded',
      (answers) => answers,
      (now) =>
        now.map((each) => ({
          ...each,
          ask: (athlete) => ({ ...each.ask(athlete), message: 'Another?' }),
        })),
    ],
    [
      'the Athletes differ',
      (answers) => ({
        ...answers,
        athletes: Object.fromEntries(
          Object.entries(answers.athletes).map(([key, each]) => [
            key,
            {
              ...each,
              goalEvents: [
                { id: '1', name: 'Another', date: each.today, priority: 'A' },
              ],
            },
          ])
        ),
      }),
      (now) => now,
    ],
  ])('refuses saved answers when %s', async (_, edit, now) => {
    await expect(
      runEval(database, countingClaude, {
        situations: now(NEW),
        saved: edit(savedNew),
      })
    ).rejects.toThrow('The saved answers are')
    expect(asked).toBe(0)
  })

  it('opens only this Coach’s answers, unchanged since they were saved', () => {
    const file = sealed(savedNew)
    expect(() => opened(file, 'another')).toThrow('not another')
    expect(() => opened(file.slice(0, -20), 'coach')).toThrow()
    expect(() =>
      opened(file.replace('"answered"', '"refused"'), 'coach')
    ).toThrow('not as they were saved')
    expect(() => opened('{}', 'coach')).toThrow('not as they were saved')
  })
})
