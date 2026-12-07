import { z } from 'zod'

/** The Athlete the signed-in person is, as `GET /v1/me` answers it. */
export const Athlete = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
})

export type Athlete = z.infer<typeof Athlete>
