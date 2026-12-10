import { describe, expect, it } from 'vitest'

import { dayNumber, dayOf } from '../days'
import { easierDay } from '../easier-day'
import { planSeason } from '../plan-season'
import { reasonsText, workoutText } from '../render'
import { readinessSeasons } from './readiness'
import { SCENARIOS } from './scenarios'

// Their frozen mornings end the Sunday before the golden plans start, so each is laid this many whole weeks later, weekday for weekday.
const WEEKS_LATER = 23

/*
 * The Proposals each Synthetic Athlete's season would get from Readiness:
 * each of their own mornings of going easier or easy only, laid over the
 * first weeks of their golden plan, with the easier day the engine offers
 * against that plan as it is, or why none. A change in how often they come
 * fails here until a reviewer approves it: run the specs with -u and read
 * the diff. No Version holds them, so they are not in the fingerprint.
 */
const rendered = readinessSeasons().flatMap(([key, season]) => {
  const input = SCENARIOS[key]
  if (input === undefined) return []
  const plan = planSeason(input)
  const lines = season.flatMap((morning) => {
    if (morning.judgement !== 'go-easier' && morning.judgement !== 'easy-only')
      return []
    const day = dayOf(dayNumber(morning.day) + WEEKS_LATER * 7)
    const today = plan.phases
      .flatMap((phase) => phase.weeks)
      .flatMap((week) => week.workouts)
      .filter((w) => w.date === day)
    const made = easierDay(input, plan, { ...morning, day })
    const heading = `${day} ${morning.judgement}`
    if (made === null)
      return [
        `${heading}: no Proposal, ${today.some((w) => w.kind === 'hard' || w.kind === 'long') ? 'no way breaks no rule' : 'nothing hard or long'}`,
      ]
    return [
      `${heading}: ${reasonsText(made.reasons).trim()}`,
      ...made.changes.flatMap(({ from, to }) => [
        `  - ${workoutText(from).trim()}`,
        `  + ${workoutText(to).trim()}`,
      ]),
      ...made.buildsBack.map(
        ({ to }) => `  builds back: ${workoutText(to).trim()}`
      ),
    ]
  })
  return [[key, `${lines.join('\n')}\n`] as const]
})

describe('the golden easier days', () => {
  it.each(rendered)('offers the %s season’s as approved', async (key, text) => {
    await expect(text).toMatchFileSnapshot(`./easier-days/${key}.txt`)
  })
})
