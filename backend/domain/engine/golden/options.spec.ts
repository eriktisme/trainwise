import { describe, expect, it } from 'vitest'

import { dayNumber, dayOf, SHORT_WEEKDAYS, weekdayIndex } from '../days'
import { optionsFor, type WorkoutOption } from '../options'
import type { PlanInput, Week, Workout } from '../index'
import { planSeason } from '../plan-season'
import { SCENARIOS } from './scenarios'

const day = (date: string) =>
  `${SHORT_WEEKDAYS[weekdayIndex(dayNumber(date))]} ${date}`

const workoutText = (w: Workout) =>
  w.kind === 'goal-event'
    ? `${day(w.date)} GOAL EVENT`
    : `${day(w.date)} ${w.template} ${w.minutes}' load ${w.trainingLoad}`

const optionText = ({
  kind,
  changes,
  buildsBack,
  week,
  violations,
}: WorkoutOption) => {
  const [chosen, other] = changes
  const what =
    other === undefined
      ? `${kind} to ${chosen === undefined ? '' : workoutText(chosen.to)}`
      : `swap with ${workoutText(other.from)}`
  const status =
    violations.length === 0
      ? 'offered'
      : `left out: ${violations.map((v) => `${v.code} ${v.date}`).join(', ')}`
  const trims = buildsBack.map(
    ({ to }) => `\n      builds back: ${workoutText(to)}`
  )
  return `    ${what}, week load ${week.trainingLoad} ${week.minutes} min: ${status}${trims.join('')}`
}

// The second Week, and the Week after each Interruption, seen from the Sunday before it.
const weeksToShow = (input: PlanInput, weeks: readonly Week[]) => {
  const mondays = new Set([
    weeks[1]?.startsOn,
    ...input.interruptions.flatMap(({ endsOn }) =>
      endsOn === null
        ? []
        : [dayOf(dayNumber(endsOn) + 7 - weekdayIndex(dayNumber(endsOn)))]
    ),
  ])
  return weeks.filter(({ startsOn }) => mondays.has(startsOn))
}

const rendered = Object.entries(SCENARIOS).map(([key, input]) => {
  const plan = planSeason(input)
  const weeks = weeksToShow(
    input,
    plan.phases.flatMap((phase) => phase.weeks)
  )
  const lines = weeks.flatMap((week) => [
    `Week from ${week.startsOn}: load ${week.trainingLoad}, ${week.minutes} min`,
    ...week.workouts.flatMap((workout) => [
      `  ${workoutText(workout)}`,
      ...optionsFor(
        input,
        plan,
        workout,
        dayOf(dayNumber(week.startsOn) - 1)
      ).map(optionText),
    ]),
  ])
  return [key, `${lines.join('\n')}\n`] as const
})

/*
 * The Workout Options each Synthetic Athlete gets. A changed option fails
 * here until a reviewer approves it: run the specs with -u and read the diff.
 */
describe('the golden Workout Options', () => {
  it.each(rendered)('offers the %s season’s as approved', async (key, text) => {
    await expect(text).toMatchFileSnapshot(`./options/${key}.txt`)
  })
})
