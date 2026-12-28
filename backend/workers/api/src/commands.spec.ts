import { describe, expect, it } from 'vitest'

import type { AthleteScope } from '@/domain/db/connection'
import { NO_LAUNCH } from '@/tests/launch'

import { commandHandlersFor } from './commands'

const ALWAYS = async () => true

describe('the Commands for the tests', () => {
  it.each([
    'noop',
    'draftTestProposal',
    'planTestWorkoutToday',
    'judgeTestWeek',
    'raceTestGoalEvent',
    'seedTestSeason',
  ])('has %s only in the local environment', (name) => {
    expect(commandHandlersFor('local', ALWAYS, NO_LAUNCH)).toHaveProperty(name)
    for (const environment of ['production', 'preview', '', undefined])
      expect(
        commandHandlersFor(environment, ALWAYS, NO_LAUNCH)
      ).not.toHaveProperty(name)
  })
})

describe('a Draft the phone asks for', () => {
  it('is refused, with a sentence for the Athlete, once their budget of Drafts is spent', async () => {
    const draft = commandHandlersFor(
      'production',
      async () => false,
      NO_LAUNCH
    ).draftSeasonPlan
    // Refused before it reaches the database, so no Athlete is needed.
    const answer = await draft?.(
      {} as AthleteScope,
      { id: 'draft', startsOn: '2026-12-10' },
      { id: 'command', createdAt: new Date() }
    )

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'too many drafts',
    })
  })
})
