import { z } from 'zod'

export const Athlete = z.object({
  id: z.uuid(),
  // The app labels a Synthetic Athlete on every screen.
  synthetic: z.boolean(),
  createdAt: z.iso.datetime(),
})

export type Athlete = z.infer<typeof Athlete>
