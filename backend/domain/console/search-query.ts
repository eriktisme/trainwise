import { z } from 'zod'

export type SearchQuery =
  | { readonly kind: 'email'; readonly email: string }
  | { readonly kind: 'athlete'; readonly athleteId: string }
  | { readonly kind: 'ticket'; readonly ticketNumber: number }
  /** None of the three, so it finds no one: the console never searches by a name or part of an email. */
  | { readonly kind: 'other' }

const TICKET = /^#?([1-9]\d{0,8})$/

/** Reads what the operator typed or pasted, such as `Name <name@example.com>` copied from an email. */
export const readSearchQuery = (typed: string): SearchQuery => {
  const text = typed.trim()
  const id = z.uuid().safeParse(text.toLowerCase())
  if (id.success) return { kind: 'athlete', athleteId: id.data }
  const ticket = TICKET.exec(text)?.[1]
  if (ticket !== undefined)
    return { kind: 'ticket', ticketNumber: Number(ticket) }
  const address = /<([^<>]+)>$/.exec(text)?.[1] ?? text
  // Looser than z.email(), so an address Clerk took is never refused here.
  return /^[^\s@]+@[^\s@]+$/.test(address)
    ? { kind: 'email', email: address }
    : { kind: 'other' }
}
