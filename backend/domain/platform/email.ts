import type { EmailFailure } from '@repo/contracts'

/** The one address TrainWise writes to people from; the binding allows no other. */
export const SUPPORT_ADDRESS = 'support@trainwise.dev'

export interface OutgoingEmail {
  readonly to: string
  readonly subject: string
  readonly text: string
  readonly headers?: Readonly<Record<string, string>>
}

/** Cloudflare's Email Sending as a Worker's binding offers it; a fake locally and in every test. */
export interface EmailBinding {
  readonly send: (
    email: OutgoingEmail & {
      readonly from: { readonly email: string; readonly name: string }
    }
  ) => Promise<{ readonly messageId: string }>
}

export type Sending =
  | { readonly outcome: 'sent'; readonly messageId: string }
  | {
      readonly outcome: 'failed'
      readonly why: EmailFailure
      readonly code: string
    }
  /** Nothing says whether it went out. */
  | { readonly outcome: 'unsure'; readonly code: string }

// https://developers.cloudflare.com/email-service/api/send-emails/workers-api/#error-codes
const WHY: Readonly<Record<string, EmailFailure>> = {
  E_SENDER_DOMAIN_NOT_AVAILABLE: 'not set up',
  E_SENDER_DOMAIN_NOT_CONFIGURED: 'not set up',
  E_EMAIL_SENDING_NOT_READY: 'not set up',
  E_SENDER_NOT_VERIFIED: 'not set up',
  E_RECIPIENT_NOT_ALLOWED: 'not set up',
  E_RECIPIENT_PLAN_RESTRICTED: 'not set up',
  E_RECIPIENT_SUPPRESSED: 'address refused',
  E_DELIVERY_FAILED: 'address refused',
  E_DAILY_LIMIT_EXCEEDED: 'too many',
  E_RATE_LIMIT_EXCEEDED: 'too many',
}

/** Cloudflare refused an email. It carries only the code, since the message may name the address. */
export class EmailRefused extends Error {
  override readonly name = 'EmailRefused'

  constructor(readonly code: string) {
    super(`Cloudflare Email Sending answered ${code}.`)
  }
}

// Between two local Workers an error keeps only its message, so the fake names its code there.
const codeOf = (error: unknown): string => {
  if (!(error instanceof Error)) return 'no code'
  const code = 'code' in error ? String(error.code) : error.message
  return /^E_[A-Z_]{1,60}\b/.exec(code)?.[0] ?? 'no code'
}

/** Sends one email from support, once: it never tries again by itself, since a second try could arrive twice. */
export const sendEmail = async (
  binding: EmailBinding,
  email: OutgoingEmail
): Promise<Sending> => {
  try {
    const { messageId } = await binding.send({
      ...email,
      from: { email: SUPPORT_ADDRESS, name: 'TrainWise' },
    })
    return { outcome: 'sent', messageId }
  } catch (error) {
    const code = codeOf(error)
    return code === 'no code' || code === 'E_INTERNAL_SERVER_ERROR'
      ? { outcome: 'unsure', code }
      : { outcome: 'failed', why: WHY[code] ?? 'refused', code }
  }
}
