import { z } from 'zod'

export const Athlete = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
})

export type Athlete = z.infer<typeof Athlete>
