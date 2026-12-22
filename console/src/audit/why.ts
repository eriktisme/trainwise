import { AuditWhy } from '@repo/contracts'

/** The fields ReasonPicker puts in a form. */
export const REASON_FIELD = 'reason'
export const TICKET_FIELD = 'ticket'

/** The reason an operator chose in a form with a ReasonPicker, or undefined when they chose none, which must stop the look. */
export const whyOf = (form: FormData): AuditWhy | undefined => {
  const ticket = form.get(TICKET_FIELD)
  return AuditWhy.safeParse({
    reason: form.get(REASON_FIELD),
    ticketNumber: ticket === null || ticket === '' ? undefined : Number(ticket),
  }).data
}
