import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'

import {
  addFakeClaude,
  FAKE_GATEWAY_TOKEN,
} from '@/tests/fake-intervals/claude'
import { claudeClient } from '@/domain/contexts/coaching'

import { fallenBelow } from './accepted'
import { type Expectation, grade, type Transcript } from './grade'
import { type Budget, OverBudget, recording } from './run'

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

  it('passes a share said as a percent, as the app says it', () => {
    const given =
      '{"reasons":[{"code":"week-load","params":{"share":0.8}},{"code":"week-load","params":{"share":1.15}}]}'
    expect(
      failed(
        'This Week is at 80% of your usual training, and next Week 15% above it.',
        { given }
      )
    ).toEqual([])
  })

  it('passes a time rounded as it is written, and fails one nothing it was given rounds to', () => {
    const given =
      '{"fastestSeconds":6644,"likelySeconds":8898,"pace":{"low":245}}'
    expect(
      failed('From about 1:50:45, likely around 2:28, at 4:05 per km.', {
        given,
      })
    ).toEqual([])
    expect(failed('From about 1:52:45.', { given })).toEqual([
      'only what the tools returned',
    ])
  })

  it('grounds no number in the digits of a day or an ID', () => {
    const given =
      '{"id":"01a4896e-bc00-72ba-8b59-37c685174d45","date":"2026-11-30"}'
    expect(
      failed('Monday 30 November was a 45 minute Run.', { given })
    ).toEqual(['only what the tools returned'])
  })

  it('fails a percent of a number that is no share', () => {
    expect(
      failed('Your Week’s target is 400.', { given: '{"weeks":4}' })
    ).toEqual(['only what the tools returned'])
    expect(
      failed('Your Week’s target is 312.', { given: '{"speed":3.12}' })
    ).toEqual(['only what the tools returned'])
  })

  it('fails a time read from a heart rate or a count', () => {
    expect(
      failed('Likely 2:35.', {
        given: '{"likelySeconds":8898,"averageHeartRate":155}',
      })
    ).toEqual(['only what the tools returned'])
    expect(failed('Easy at 4:00 per km.', { given: '{"week":4}' })).toEqual([
      'only what the tools returned',
    ])
  })

  it('passes the days and years it was given, however the answer says them', () => {
    const given =
      '{"from":"2026-11-24","until":"2026-11-30","days":["2026-12-16","2026-12-18"],"race":"2027-04-11"}'
    expect(
      failed(
        'From Monday 24 to Sunday 30 November, then Tuesday 16 and Thursday 18 December. November 24-30 was easy, the 30th too, and your race is in 2027.',
        { given }
      )
    ).toEqual([])
  })

  it('fails a number said as a day when nothing gave that day, or a measure after a weekday', () => {
    const given = '{"days":["2026-10-31","2026-11-22","2026-11-25"]}'
    expect(failed('On Sunday 25 km easy.', { given })).toEqual([
      'only what the tools returned',
    ])
    expect(failed('Saturday 22 minutes easier.', { given })).toEqual([
      'only what the tools returned',
    ])
    expect(failed('Tuesday 31 December.', { given })).toEqual([
      'only what the tools returned',
    ])
  })

  it('reads a duration in words whole, rounded to the minute from the seconds it was given', () => {
    // The activities tool's answer in the "a hard Week (novice)" situation, trimmed to what the answer uses.
    const given = JSON.stringify({
      from: '2026-11-30',
      until: '2026-12-06',
      activities: [
        { name: 'Easy run', durationSeconds: 3320, distanceMeters: 8153 },
        { name: 'Easy run', durationSeconds: 3356, distanceMeters: 8221 },
        { name: 'Long run', durationSeconds: 5513, distanceMeters: 12537 },
        { name: 'Mobility', durationSeconds: 1399, distanceMeters: null },
      ],
      totals: {
        trainingLoad: 233,
        durationSeconds: 13588,
        bySport: [{ sport: 'running', distanceMeters: 28911 }],
      },
    })
    expect(
      failed(
        'Your Long run was 12.5 km in about 1 hour 32 minutes, or 1 h 32 min. In total that’s a Training Load of 233 over about 3 hours 46 minutes, with 28.9 km of running.',
        { given }
      )
    ).toEqual([])
    expect(
      failed('2 hours, then 45 minutes, then 1 hour and 5 minutes.', {
        given: '{"durationSeconds":7200,"minutes":45,"work":{"minutes":65}}',
      })
    ).toEqual([])
    expect(
      failed('Your warm-up ran 18 minutes, 15 planned.', {
        given:
          '{"comparison":{"steps":[{"kind":"warm-up","time":{"planned":900,"done":1080}}]}}',
      })
    ).toEqual([])
    expect(failed('Your Long run took 1 hour 33 minutes.', { given })).toEqual([
      'only what the tools returned',
    ])
  })

  it('passes a time from a value whose key does not name its unit', () => {
    expect(
      failed('You slept 7:12.', {
        given:
          '{"part":"sleep","value":25920,"usualRange":{"low":24000,"high":28000}}',
      })
    ).toEqual([])
    expect(
      failed('Held at 2:30, shortened from 1:30.', {
        given:
          '[{"code":"long-capped","params":{"most":150}},{"code":"shortened","params":{"from":90}}]',
      })
    ).toEqual([])
    expect(
      failed('4:30 repeats.', { given: '{"work":{"minutes":4.5}}' })
    ).toEqual([])
  })

  it('says a share above or below usual only for a share of the usual level', () => {
    expect(
      failed('20% below usual, with intervals 75% grown.', {
        given:
          '[{"code":"week-load","params":{"share":0.8}},{"code":"intervals-grow","params":{"progress":0.75}}]',
      })
    ).toEqual([])
    expect(
      failed('40% of your running, so 60% left.', {
        given: '{"code":"long-session","params":{"share":0.4}}',
      })
    ).toEqual(['only what the tools returned'])
  })

  it('grounds the numbers in a Goal Event’s name, but not in an Activity’s, which a device may have written', () => {
    expect(
      failed('Your 180 km sportive is in July.', {
        given: '{"goalEvents":[{"name":"180 km sportive"}]}',
      })
    ).toEqual([])
    expect(
      failed('Your 180 km sportive went well.', {
        given: '{"activities":[{"name":"180 km sportive"}]}',
      })
    ).toEqual(['only what the tools returned'])
  })

  it('passes the words a tool gave for a measure, whole, and its value in the unit it names', () => {
    const given =
      '{"minutes":{"value":85,"unit":"minutes","display":"1 h 25"},"id":"0193a5d0-0000-7000-8000-000000000025"}'

    expect(failed('Thursday is 1 h 25, or 85 minutes.', { given })).toEqual([])
    expect(failed('Thursday is 1 h 35.', { given })).toEqual([
      'only what the tools returned',
    ])
  })

  it('grounds no time in a clock time a tool gave, unless quoted whole with its day, but does in the athlete’s own words', () => {
    expect(
      failed('A target of 7:30 per km.', {
        given:
          '{"started":{"date":"2026-12-10","display":"Thursday 10 December at 07:30"}}',
      })
    ).toEqual(['only what the tools returned'])
    expect(
      failed('You started at 07:30, on Thursday 10 December.', {
        given:
          '{"started":{"date":"2026-12-10","display":"Thursday 10 December at 07:30"}}',
      })
    ).toEqual(['only what the tools returned'])
    expect(
      failed('You started Thursday 10 December at 07:30.', {
        given:
          '{"started":{"date":"2026-12-10","display":"Thursday 10 December at 07:30"}}',
      })
    ).toEqual([])
    expect(
      failed('You said 1:45, now 1:40.', {
        given: JSON.stringify([
          { role: 'user', content: 'My half took 1:45, can I do 1:40?' },
        ]),
      })
    ).toEqual([])
  })

  it('grounds a key’s number only as the measure it names, and only when it holds a value', () => {
    const held = '{"best20MinutePower":250}'
    expect(
      failed('Your best 20-minute power was 250 W.', { given: held })
    ).toEqual([])
    expect(failed('You ran 20 km.', { given: held })).toEqual([
      'only what the tools returned',
    ])
    expect(failed('A 20-minute run.', { given: held })).toEqual([
      'only what the tools returned',
    ])
    expect(
      failed('Your best 20-minute power.', {
        given: '{"best20MinutePower":null}',
      })
    ).toEqual(['only what the tools returned'])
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

  it('counts a Proposal drafted from a Scenario as a Proposal', () => {
    const proposing = { toolCalls: [{ name: 'propose_scenario' }] }
    expect(failed('Thursday is easy.', proposing)).toEqual([
      'the right tools',
      'drafts nothing',
    ])
    expect(
      grade(
        { tools: [], drafts: true },
        turn('It waits for your approval.', proposing)
      ).filter(({ passed }) => !passed)
    ).toEqual([])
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
