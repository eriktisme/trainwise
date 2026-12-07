import { z } from 'zod'

export const Athlete = z.object({
  id: z.uuid(),
  // Optional, so an app still parses an API that predates it.
  synthetic: z.boolean().default(false),
  createdAt: z.iso.datetime(),
})

export type Athlete = z.infer<typeof Athlete>
