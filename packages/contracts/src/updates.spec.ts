import { describe, expect, it } from 'vitest'

import { DEFAULT_COACH_SETTINGS } from './coach-settings'
import { UpdatePage } from './updates'

const page = (interruption: Record<string, unknown>) => ({
  activities: { changed: [], removed: [] },
  interruptions: [interruption],
  cursor: 'cursor',
  hasMore: false,
})

// An illness, injury or surgery is health data, so nothing else about one may reach a phone.
describe('the time off an Update carries', () => {
  it('holds only its ID, type, dates and restriction, whatever else is sent', () => {
    const parsed = UpdatePage.parse(
      page({
        id: '01936f6e-4c3a-7d2b-9a41-5e2f8c1b0a77',
        type: 'injury',
        startsOn: '2026-03-02',
        endsOn: null,
        restriction: 'no-running',
        easeBack: false,
        athleteId: '01936f6e-4c3a-7d2b-9a41-5e2f8c1b0a78',
        notes: 'Something the Athlete never typed into TrainWise',
      })
    )

    expect(new Set(Object.keys(parsed.interruptions?.[0] ?? {}))).toEqual(
      new Set(['easeBack', 'endsOn', 'id', 'restriction', 'startsOn', 'type'])
    )
  })
})

describe('the Coach Settings an Update carries', () => {
  it('reads Check-ins, Insights, the Weekly Review and Workout Reviews as on from an API that does not know their switches yet', () => {
    const {
      notifyCheckIns: _checkIns,
      notifyInsights: _insights,
      notifyWeeklyReview: _weeklyReview,
      notifyWorkoutReviews: _workoutReviews,
      ...older
    } = DEFAULT_COACH_SETTINGS
    const parsed = UpdatePage.parse({
      activities: { changed: [], removed: [] },
      coachSettings: older,
      cursor: 'cursor',
      hasMore: false,
    })

    expect(parsed.coachSettings?.notifyCheckIns).toBe(true)
    expect(parsed.coachSettings?.notifyInsights).toBe(true)
    expect(parsed.coachSettings?.notifyWeeklyReview).toBe(true)
    expect(parsed.coachSettings?.notifyWorkoutReviews).toBe(true)
  })
})
