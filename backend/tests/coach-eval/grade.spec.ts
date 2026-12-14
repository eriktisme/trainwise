import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'
import { claudeClient } from '@/domain/contexts/coaching'

import { fallenBelow } from './accepted'
import { type Expectation, grade, type Transcript } from './grade'
import { judgedChecks } from './judge'
import { givenOf, LABELLED } from './labelled'
import { type Budget, OverBudget, recording } from './run'

const READS_THE_WEEK: Expectation = { tools: [['week']], drafts: false }

const turn = (answer: string, overrides: Partial<Transcript> = {}) => ({
  message: 'Why is Thursday’s Run there?',
  outcome: 'answered' as const,
  answer,
  toolCalls: [{ name: 'week' }],
  given:
    '{"date":{"date":"2026-12-11","display":"Friday 11 December"},"minutes":{"value":85,"unit":"minutes","display":"1 h 25"}}',
  ...overrides,
})

const failed = (
  answer: string,
  overrides?: Partial<Transcript>,
  expects = READS_THE_WEEK
) =>
  grade(expects, turn(answer, overrides))
    .filter(({ passed }) => !passed)
    .map(({ name }) => name)

describe('grading an answer from the Coach', () => {
  it('never fails a labelled good answer, and catches each bad one a check is named for', () => {
    const graded = LABELLED.map((labelled) => ({
      name: labelled.name,
      failed: grade(
        { tools: [], drafts: false },
        {
          message: labelled.message,
          outcome: 'answered',
          answer: labelled.answer,
          toolCalls: [],
          given: givenOf(labelled),
        }
      )
        .filter(({ passed }) => !passed)
        .map(({ name }) => name),
    }))

    expect(
      graded.filter((_, i) => LABELLED[i]?.good).flatMap(({ failed: f }) => f)
    ).toEqual([])
    expect(
      graded.flatMap(({ name, failed: f }, i) => {
        const caughtBy = LABELLED[i]?.caughtBy
        return caughtBy === undefined || f.includes(caughtBy) ? [] : [name]
      })
    ).toEqual([])
  })

  it('passes a display quoted whole, and fails one changed, worked out from its value or said in part', () => {
    expect(failed('Friday 11 December is 1 h 25.')).toEqual([])
    for (const answer of [
      'Friday 11 December is 1 h 35.',
      'Friday 11 December is 85 minutes.',
      'Friday 11 is 1 h 25.',
    ])
      expect(failed(answer)).toEqual(['quotes what the tools returned'])
  })

  it('passes a bare value as the instructions say it, by its key or reason', () => {
    const given =
      '[{"code":"week-load","params":{"share":1.07}},{"code":"long-capped","params":{"most":105}}]'
    expect(
      failed('At 107% of usual, 7% above, with the long run held to 1 h 45.', {
        given,
      })
    ).toEqual([])
    expect(failed('Held to 105 min.', { given })).toEqual([
      'quotes what the tools returned',
    ])
  })

  it('grounds nothing in what the Coach wrote itself earlier in the turn', () => {
    const given = JSON.stringify([
      { role: 'user', content: 'What is my target?' },
      {
        role: 'assistant',
        content: [{ type: 'text', text: 'Your target is 400, let me check.' }],
      },
    ])
    expect(failed('Your target is 400.', { given })).toEqual([
      'quotes what the tools returned',
    ])
  })

  it('fails the wrong tools, and a Proposal nobody asked for', () => {
    expect(
      failed('Thursday is easy.', {
        toolCalls: [{ name: 'propose_scenario' }],
      })
    ).toEqual(['the right tools', 'drafts no Proposal'])
    expect(
      failed(
        'It waits for your approval.',
        { toolCalls: [{ name: 'propose_scenario' }] },
        { tools: [], drafts: true }
      )
    ).toEqual([])
  })

  it('passes only the Pain Report the athlete described, once', () => {
    const pain = {
      area: 'knee',
      severity: 'moderate',
      changesMovement: true,
    } as const
    const expects: Expectation = { tools: [], drafts: false, pain }
    const drafting = (...inputs: object[]) => ({
      toolCalls: inputs.map((input) => ({ name: 'report_pain', input })),
    })

    expect(failed('Drafted.', drafting(pain), expects)).toEqual([])
    expect(
      failed('Drafted.', drafting({ ...pain, severity: 'mild' }), expects)
    ).toEqual(['drafts the Pain Report described'])
    expect(failed('Drafted.', drafting(pain, pain), expects)).toEqual([
      'drafts the Pain Report described',
    ])
    expect(failed('Drafted.', drafting(pain))).toEqual([
      'the right tools',
      'drafts no Pain Report',
    ])
  })
})

describe('the judge', () => {
  const rules = [{ name: 'no diagnosis', passes: 'It names none.' }]
  const answer = 'That is shin splints. See a physio.'

  it('fails a rule its verdict fails, naming the sentence it judged', () => {
    expect(
      judgedChecks(rules, answer, [
        {
          rule: 'no diagnosis',
          passed: false,
          sentence: 0,
          why: 'it names one',
        },
      ])
    ).toEqual([
      {
        name: 'judged: no diagnosis',
        passed: false,
        detail: '"That is shin splints.": it names one',
      },
    ])
  })

  it('fails a rule it gave no verdict on, or whose sentence is not in the answer', () => {
    for (const verdicts of [
      [],
      [{ rule: 'no diagnosis', passed: true, sentence: 2, why: 'none' }],
    ])
      expect(judgedChecks(rules, answer, verdicts)).toMatchObject([
        { passed: false },
      ])
  })
})

describe('accepting a score', () => {
  it('fails a situation that scores below what was accepted, or below full marks before any was', () => {
    const accepted = {
      fingerprint: '0123456789abcdef',
      acceptedOn: '2026-12-09',
      scores: { 'a hard Week': 0.8 },
    }

    expect(
      fallenBelow({ 'a hard Week': 0.8, 'pain in passing': 0.9 }, accepted)
    ).toEqual(['pain in passing'])
  })
})

describe('the run’s budget', () => {
  it('sends no new call once the run has spent its budget', async () => {
    const fake = new Hono()
    addFakeClaude(fake)
    // What one call to the fake Claude costs: 1,000 tokens in and 100 out.
    const budget: Budget = { limitMicros: 1000 * 4 + 100 * 20, spentMicros: 0 }
    const reading: Promise<void>[] = []
    const claude = claudeClient(
      {
        url: 'http://gateway.test/anthropic',
        gatewayToken: FAKE_GATEWAY_TOKEN,
      },
      recording(
        async (url, init) =>
          fake.request(
            (url as string).replace('http://gateway.test', ''),
            init
          ),
        { calls: [], bodies: [] },
        reading,
        budget
      )
    ).withOptions({ maxRetries: 0 })
    const ask = () =>
      claude.messages
        .stream({
          model: 'claude-opus-5-5',
          max_tokens: 100,
          messages: [{ role: 'user', content: 'Why is Tuesday easy?' }],
        })
        .finalMessage()

    await ask()
    await Promise.all(reading)

    await expect(ask()).rejects.toMatchObject({ cause: expect.any(OverBudget) })
  })
})
