import type { AthleteScope } from '@/domain/db/connection'
import { recordMessage } from '@/domain/outbox'

import { ACCEPTED, type CommandHandler, refused } from '../domain/command'

export class NoopFailed extends Error {
  constructor() {
    super('The noop Command was asked to fail.')
    this.name = 'NoopFailed'
  }
}

// Writes before it decides, so a test sees a refusal or a failure leave nothing behind.
export const noop: CommandHandler<'noop', AthleteScope> = async (
  athlete,
  { outcome }
) => {
  await recordMessage(athlete, { type: 'noop', payload: {} })
  if (outcome === 'fail') throw new NoopFailed()
  if (outcome === 'refuse')
    return refused(
      'asked to refuse',
      'TrainWise refused this change, as it asked.'
    )
  return ACCEPTED
}
