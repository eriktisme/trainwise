import { describe, expect, it } from 'vitest'

import {
  IntervalsWebhookBody,
  webhookEventsOf,
  webhookMessageName,
  workOf,
} from './webhook'

const eventsOf = (body: unknown) =>
  webhookEventsOf(IntervalsWebhookBody.parse(body))

describe("an Intervals.icu webhook's events", () => {
  it('keeps only IDs and times, whatever else Intervals.icu sends', () => {
    const [event] = eventsOf({
      secret: 'ignored',
      events: [
        {
          athlete_id: 'i100001',
          type: 'ACTIVITY_UPLOADED',
          timestamp: '2027-01-12T18:00:00.000+00:00',
          activity: { id: 'i777', name: 'Morning run', average_heartrate: 141 },
        },
      ],
    })

    expect(event).toEqual({
      providerAthleteId: 'i100001',
      type: 'ACTIVITY_UPLOADED',
      activityId: 'i777',
      timestamp: '2027-01-12T18:00:00.000+00:00',
      fingerprint: expect.any(String),
    })
  })

  it('skips an event that names no Athlete, rather than refusing the rest', () => {
    const events = eventsOf({
      events: [
        { type: 'ACTIVITY_UPLOADED' },
        { athlete_id: 'i100001', type: 'SPORT_SETTINGS_UPDATED' },
      ],
    })

    expect(events.map((event) => event.type)).toEqual([
      'SPORT_SETTINGS_UPDATED',
    ])
  })

  it('takes a webhook of any length, rather than refusing a long one', () => {
    const events = Array.from({ length: 1001 }, (_, at) => ({
      athlete_id: 'i100001',
      type: 'ACTIVITY_UPLOADED',
      activity: { id: `i${at}` },
    }))

    expect(IntervalsWebhookBody.safeParse({ events }).success).toBe(true)
  })
})

describe('what each event asks for', () => {
  const event = (type: string, activityId: string | null = 'i777') => ({
    providerAthleteId: 'i100001',
    type,
    activityId,
    timestamp: '2027-01-12T18:00:00Z',
    fingerprint: `${type}:${activityId}`,
  })

  it('looks the Activity up again for an upload, a change, a new analysis and a deletion', () => {
    expect(
      [
        'ACTIVITY_UPLOADED',
        'ACTIVITY_UPDATED',
        'ACTIVITY_ANALYZED',
        'ACTIVITY_DELETED',
      ].map((type) => workOf(event(type)))
    ).toEqual(
      Array.from({ length: 4 }, () => ({
        type: 'sync activity',
        activityId: 'i777',
      }))
    )
  })

  it('syncs Thresholds when sport settings change, wellness when it changes, and checks the Connection when access changes', () => {
    expect(workOf(event('SPORT_SETTINGS_UPDATED', null))).toEqual({
      type: 'sync thresholds',
    })
    expect(workOf(event('WELLNESS_UPDATED', null))).toEqual({
      type: 'sync wellness',
    })
    expect(workOf(event('APP_SCOPE_CHANGED', null))).toEqual({
      type: 'check intervals access',
    })
  })

  it('ignores what TrainWise does not follow', () => {
    expect(workOf(event('CALENDAR_UPDATED', null))).toBeUndefined()
    expect(workOf(event('ACTIVITY_UPLOADED', null))).toBeUndefined()
  })

  it('names a repeated delivery the same, and a later event about the same Activity differently', () => {
    const first = event('ACTIVITY_UPDATED')

    expect(webhookMessageName('a', first)).toBe(
      webhookMessageName('a', { ...first })
    )
    expect(webhookMessageName('a', first)).not.toBe(
      webhookMessageName('a', { ...first, timestamp: '2027-01-12T18:05:00Z' })
    )
    expect(webhookMessageName('a', first)).not.toBe(
      webhookMessageName('b', first)
    )
  })

  it('tells events without a time apart by what they say, and a repeat of one by nothing', () => {
    const [uploaded, renamed, again] = eventsOf({
      events: [
        {
          athlete_id: 'i1',
          type: 'ACTIVITY_UPDATED',
          activity: { id: 'i7', name: 'Run' },
        },
        {
          athlete_id: 'i1',
          type: 'ACTIVITY_UPDATED',
          activity: { id: 'i7', name: 'Hill run' },
        },
        {
          type: 'ACTIVITY_UPDATED',
          activity: { name: 'Run', id: 'i7' },
          athlete_id: 'i1',
        },
      ],
    })
    if (uploaded === undefined || renamed === undefined || again === undefined)
      throw new Error('Three events were sent.')

    expect(webhookMessageName('a', uploaded)).not.toBe(
      webhookMessageName('a', renamed)
    )
    expect(webhookMessageName('a', uploaded)).toBe(
      webhookMessageName('a', again)
    )
  })
})
