import { z } from 'zod'

/**
 * Whether the Athlete has connected Intervals.icu, which `GET`, `PUT` and
 * `DELETE /v1/providers/intervals` answer. `lost` means Intervals.icu stopped
 * accepting TrainWise's access, such as after the Athlete removed it there:
 * TrainWise reads nothing more until they connect again.
 */
export const IntervalsConnection = z.discriminatedUnion('status', [
  z.object({ status: z.literal('connected'), connectedAt: z.iso.datetime() }),
  z.object({
    status: z.literal('lost'),
    connectedAt: z.iso.datetime(),
    lostAt: z.iso.datetime(),
  }),
  z.object({ status: z.literal('not connected') }),
])

export type IntervalsConnection = z.infer<typeof IntervalsConnection>

/** Where the app sends the Athlete to approve access, which `POST /v1/providers/intervals/authorize` answers. */
export const IntervalsAuthorization = z.object({ authorizeUrl: z.url() })

export type IntervalsAuthorization = z.infer<typeof IntervalsAuthorization>

/** What Intervals.icu handed back to the app, which `PUT /v1/providers/intervals` turns into a connection. */
export const ConnectIntervals = z.object({
  code: z.string().min(1).max(512),
  state: z.string().min(1).max(1024),
})

export type ConnectIntervals = z.infer<typeof ConnectIntervals>

/** Why `PUT /v1/providers/intervals` did not connect: too late or someone else's, refused, or no answer. */
export const IntervalsRefusal = z.object({
  error: z.enum(['expired', 'refused', 'unavailable']),
})

export type IntervalsRefusal = z.infer<typeof IntervalsRefusal>

/**
 * Whether the Athlete has connected Hevy, which `GET`, `PUT` and
 * `DELETE /v1/providers/hevy` answer, in the same shape as Intervals.icu's.
 * `lost` means Hevy stopped accepting TrainWise's access, such as after the
 * Athlete removed it there: nothing reaches Hevy until they connect again.
 */
export const HevyConnection = IntervalsConnection

export type HevyConnection = IntervalsConnection

/** Where the app sends the Athlete to let TrainWise into Hevy, which `POST /v1/providers/hevy/authorize` answers. */
export const HevyAuthorization = IntervalsAuthorization

export type HevyAuthorization = IntervalsAuthorization

/** What Hevy handed back to the app, which `PUT /v1/providers/hevy` turns into a connection. */
export const ConnectHevy = ConnectIntervals

export type ConnectHevy = ConnectIntervals

/** Why `PUT /v1/providers/hevy` did not connect: too late or someone else's, refused, or no answer. */
export const HevyRefusal = IntervalsRefusal

export type HevyRefusal = IntervalsRefusal

// A word the providers context uses, such as `sent` or `unreachable`: open, so a new one never stops an older phone's Update.
const DeliveryWord = z.string().min(1).max(64)

/** Where one Workout's Delivery stands, a run or ride to Intervals.icu and strength to Hevy, as an Update carries it. */
export const WorkoutDelivery = z.object({
  /** The Workout's ID, the one a Season Plan Version and a Match name. */
  workoutId: z.uuid(),
  date: z.iso.date(),
  /** `sending`, `sent` or `failed`. */
  status: DeliveryWord,
  /** Why it failed: `unreachable`, `no calendar access`, `not connected` or Hevy's `routine limit`; null unless failed. */
  failure: DeliveryWord.nullable(),
  /** When it last changed, such as when Intervals.icu last did not answer. */
  updatedAt: z.iso.datetime(),
})

export type WorkoutDelivery = z.infer<typeof WorkoutDelivery>
