import { z } from 'zod'

/** What the paywall sells, by RevenueCat's name for it: `waitlist` is the first year offer, for an Athlete who joined the waitlist before launch. */
export const Offering = z.enum(['default', 'waitlist'])

export type Offering = z.infer<typeof Offering>

/** What `GET /v1/offering` answers, asked when the paywall opens. */
export const OfferingAnswer = z.object({ offering: Offering })

export type OfferingAnswer = z.infer<typeof OfferingAnswer>
