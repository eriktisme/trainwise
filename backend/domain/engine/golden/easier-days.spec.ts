import { describe, expect, it } from 'vitest'

import { buildBackGradually } from '../build-back'
import { checkChange } from '../check'
import { dayNumber, dayOf, weekdayIndex } from '../days'
import { easierDay } from '../easier-day'
import { withChanges } from '../options'
import { planSeason } from '../plan-season'
import { reasonsText, workoutText } from '../render'
import { readinessSeasons } from './readiness'
import { SCENARIOS } from './scenarios'
import { keepsTodayNoHarder } from '../today'

const mondayOf = (day: string) =>
  dayNumber(day) - weekdayIndex(dayNumber(day))

/*
 * The Proposals each Synthetic Athlete's season would get from Readiness:
 * each of their own mornings of going easier or easy only, laid whole weeks
 * later onto their golden plan, weekday for weekday, with the easier day the
 * engine offers against that plan as it is, or why none, and whether
 * drafting's own checks would refuse it. A change in how often they come
 * fails here until a reviewer approves it: run the specs with -u and read
 * the diff. No Version holds them, so they are not in the fingerprint.
 */
const rendered = readinessSeasons().flatMap(([key, season]) => {
  const input = SCENARIOS[key]
  if (input === undefined) return []
  const plan = planSeason(input)
  const first = season[0]?.day ?? plan.startsOn
  // Whole weeks from their first frozen morning to the plan's first week, so each lands on its own weekday.
  const later = mondayOf(plan.startsOn) - mondayOf(first)
  const days = plan.phases
    .flatMap((phase) => phase.weeks)
    .flatMap((week) => week.workouts)
  const last = days.at(-1)?.date ?? plan.startsOn
  const lines = season.flatMap((morning) => {
    if (morning.judgement !== 'go-easier' && morning.judgement !== 'easy-only')
      return []
    const day = dayOf(dayNumber(morning.day) + later)
    const heading = `${day} ${morning.judgement}`
    if (day < plan.startsOn || day > last)
      return [`${heading}: outside the plan`]
    const today = days.filter((w) => w.date === day)
    const made = easierDay(input, plan, { ...morning, day })
    if (made === null)
      return [
        `${heading}: no Proposal, ${today.some((w) => w.kind === 'hard' || w.kind === 'long') ? 'no way breaks no rule' : 'nothing hard or long'}`,
      ]
    // The checks drafting runs again: today no harder, then every rule with the trims.
    const whole = [...made.changes, ...made.buildsBack]
    const drafts =
      keepsTodayNoHarder(plan, made.changes, day) &&
      buildBackGradually(input, plan, withChanges(plan, whole)).length === 0 &&
      checkChange(input, plan, withChanges(plan, whole)).length === 0
    return [
      `${heading}${drafts ? '' : ' REFUSED BY DRAFTING'}: ${reasonsText(made.reasons).trim()}`,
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
