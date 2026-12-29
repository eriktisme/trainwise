import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { OpenedByPress } from '../../opened'
import { Athlete } from './athlete'

vi.mock('cloudflare:workers', () => ({ env: {} }))

const found = '0198f2c4-7d1e-7a3b-8c5d-1234567890ab'
const unchecked = { outcome: 'could not check', why: 'timed out' } as const

const shown = (id: string) =>
  renderToStaticMarkup(
    createElement(
      OpenedByPress,
      {
        value: {
          byPath: {
            [`/athletes/${found}`]: {
              status: 'opened',
              at: 1,
              why: { reason: 'incident', ticketNumber: 12 },
              page: {
                athlete: {
                  id: found,
                  signedUpAt: '2026-12-01T08:00:00Z',
                  synthetic: false,
                },
                checks: {
                  coach: unchecked,
                  activities: unchecked,
                  delivery: unchecked,
                  plan: unchecked,
                  access: unchecked,
                },
              },
            },
          },
          show: () => undefined,
        },
      },
      createElement(Athlete, { id })
    )
  )

describe('an Athlete’s page', () => {
  it('shows the one the search opened, for its reason, and asks why for any other', () => {
    expect(shown(found)).toContain('Incident, ticket 12')
    expect(shown('0198f2c4-7d1e-7a3b-8c5d-000000000000')).toContain(
      'Choose a reason'
    )
  })
})
