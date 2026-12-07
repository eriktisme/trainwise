import { z } from 'zod'

/** The Athlete the signed-in person is, as `GET /v1/me` answers it. */
export const Athlete = z.object({
  /** A UUIDv7, made by the API when the Athlete was made. */
  id: z.uuid(),
  /** When the Athlete was made, as an ISO 8601 time in UTC. */
  createdAt: z.iso.datetime(),
})

export type Athlete = z.infer<typeof Athlete>
