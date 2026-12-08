import type { PlannedPhase } from '@repo/contracts'
import { describe, expect, it } from 'vitest'

import { week, workout } from './fixtures'
import { watchProblem, watchRows } from './watch'

const id = (n: number) =>
  `0193a1b2-0000-7000-8000-${String(n).padStart(12, '0')}`

const TODAY = '2026-12-09'
const HERE = { today: TODAY, done: new Set<string>(), connected: true }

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
      HERE
    )

    expect(rows.map(({ workoutId, status }) => [workoutId, status])).toEqual([
      [id(2), 'on-watch'],
      [id(3), 'not-sent'],
      [id(4), 'app-only'],
      [id(5), 'waiting'],
      [id(6), 'sending'],
    ])
  })

  it('leaves out a Workout already done that was never sent, as it never will be, and keeps one that was', () => {
    const shown = (sent: ReturnType<typeof delivery>[]) =>
      watchRows(PLAN, sent, [], { ...HERE, done: new Set([id(2)]) }).map(
        ({ workoutId }) => workoutId
      )

    expect(shown([])).toEqual([id(3), id(4), id(5), id(6)])
    expect(shown([delivery(2, 'sent')])).toEqual([
      id(2),
      id(3),
      id(4),
      id(5),
      id(6),
    ])
  })

  it('calls nothing on its way once Intervals.icu is disconnected or lost, and asks to connect again', () => {
    const rows = watchRows(
      PLAN,
      [delivery(2, 'sent'), delivery(6, 'sending')],
      [],
      {
        ...HERE,
        connected: false,
      }
    )

    expect(rows.map(({ workoutId, status }) => [workoutId, status])).toEqual([
      [id(2), 'on-watch'],
      [id(3), 'not-sent'],
      [id(4), 'app-only'],
      [id(5), 'not-sent'],
      [id(6), 'not-sent'],
    ])
    expect(watchProblem(rows, false)?.reconnect).toBe(true)
  })

  it('asks to connect again once Intervals.icu is lost, even with everything already on the watch', () => {
    const sent = [2, 3, 5, 6, 7].map((each) => delivery(each, 'sent'))
    const rows = watchRows(PLAN, sent, [], { ...HERE, connected: false })

    expect(watchProblem(rows, false)?.reconnect).toBe(true)
  })

  it('leaves out a Goal Event no longer in the list, which TrainWise never sends', () => {
    const race = id(9)
    const plan: PlannedPhase[] = [
      {
        ...PLAN[0]!,
        weeks: [
          week('2026-12-07', [
            workout('2026-12-12', 'running', 60, {
              id: race,
              goalEventId: 'gone',
            }),
          ]),
        ],
      },
    ]

    expect(watchRows(plan, [], [], HERE)).toEqual([])
  })

  it('asks the Athlete to connect again only when that is what stops it, and otherwise says TrainWise tries again', () => {
    const unreachable = watchRows(
      PLAN,
      [delivery(3, 'failed', 'unreachable')],
      [],
      HERE
    )
    const notConnected = watchRows(
      PLAN,
      [
        delivery(3, 'failed', 'unreachable'),
        delivery(5, 'failed', 'not connected'),
      ],
      [],
      HERE
    )

    expect(watchProblem(unreachable, true)?.reconnect).toBe(false)
    expect(watchProblem(notConnected, true)?.reconnect).toBe(true)
    expect(watchProblem(watchRows(PLAN, [], [], HERE), true)).toBeUndefined()
  })
})
