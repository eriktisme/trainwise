import { z } from 'zod'

export const Athlete = z.object({
  id: z.uuid(),
  // The app labels a Synthetic Athlete on every screen; optional, so an older API still parses.
  synthetic: z.boolean().default(false),
  createdAt: z.iso.datetime(),
})

export type Athlete = z.infer<typeof Athlete>
