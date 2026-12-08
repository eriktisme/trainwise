import type { PlannedPhase } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { week, workout } from './fixtures'
import { watchProblem, watchRows } from './watch'

const id = (n: number) =>
  `0193a1b2-0000-7000-8000-${String(n).padStart(12, '0')}`

const TODAY = '2026-12-09'
// Early in the day, when TrainWise still sends today's Workouts.
const MORNING = new Date('2026-12-09T08:00:00Z')

const PLAN: PlannedPhase[] = [
  {
    kind: 'base',
    startsOn: '2026-12-07',
    endsOn: '2026-12-20',
    weeks: [
      week('2026-12-07', [
        workout('2026-12-08', 'running', 45, { id: id(1) }),
        workout('2026-12-09', 'running', 50, { id: id(2) }),
        workout('2026-12-10', 'cycling', 90, { id: id(3) }),
        workout('2026-12-11', 'strength', 40, { id: id(4) }),
        workout('2026-12-12', 'running', 60, { id: id(5) }),
      ]),
      week('2026-12-14', [
        workout('2026-12-15', 'running', 45, { id: id(6) }),
        workout('2026-12-16', 'running', 45, { id: id(7) }),
      ]),
    ],
  },
]

const delivery = (
  n: number,
  status: string,
  failure: string | null = null
) => ({
  workoutId: id(n),
  status,
  failure,
  updatedAt: new Date('2026-12-09T06:52:00Z'),
})

describe('what is on the watch', () => {
  it("shows today's and the next six days' Workouts by where each Delivery stands, and strength as staying in the app", () => {
    const rows = watchRows(
      PLAN,
      [
        delivery(1, 'sent'),
        delivery(2, 'sent'),
        delivery(3, 'failed', 'unreachable'),
        delivery(6, 'sending'),
      ],
      [],
      TODAY,
      MORNING
    )

    expect(rows.map(({ workoutId, status }) => [workoutId, status])).toEqual([
      [id(2), 'on-watch'],
      [id(3), 'not-sent'],
      [id(4), 'app-only'],
      [id(5), 'waiting'],
      [id(6), 'sending'],
    ])
  })

  it('leaves out a day already begun somewhere that was never sent, as it never will be, and keeps one that was', () => {
    const afternoon = new Date('2026-12-09T12:00:00Z')
    const shown = (sent: ReturnType<typeof delivery>[]) =>
      watchRows(PLAN, sent, [], TODAY, afternoon).map(
        ({ workoutId }) => workoutId
      )

    expect(shown([])).toEqual([id(3), id(4), id(5), id(6), id(7)])
    expect(shown([delivery(2, 'sent')])).toEqual([
      id(2),
      id(3),
      id(4),
      id(5),
      id(6),
      id(7),
    ])
  })

  it('asks the Athlete to connect again only when that is what stops it, and otherwise says TrainWise tries again', () => {
    const unreachable = watchRows(
      PLAN,
      [delivery(3, 'failed', 'unreachable')],
      [],
      TODAY,
      MORNING
    )
    const notConnected = watchRows(
      PLAN,
      [
        delivery(3, 'failed', 'unreachable'),
        delivery(5, 'failed', 'not connected'),
      ],
      [],
      TODAY,
      MORNING
    )

    expect(watchProblem(unreachable)?.reconnect).toBe(false)
    expect(watchProblem(notConnected)?.reconnect).toBe(true)
    expect(
      watchProblem(watchRows(PLAN, [], [], TODAY, MORNING))
    ).toBeUndefined()
  })
})
