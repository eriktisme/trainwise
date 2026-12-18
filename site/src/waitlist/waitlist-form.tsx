'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState, type MouseEvent } from 'react'
import { useForm, type FieldErrors } from 'react-hook-form'

import type { Place } from './place'
import { WaitlistAnswer, WaitlistRequest, type JoinResult } from './schema'
import { TURNSTILE_FIELD, turnstileIn } from './turnstile'

/** Where a form starts: ready, or the answer a form without JavaScript got from /waitlist. */
export type Start = 'ready' | JoinResult | 'needs-javascript'

const NOT_AN_EMAIL = 'Enter a full email address, like name@example.com.'
const UNREACHABLE =
  "Couldn't reach TrainWise. Check your connection and try again."
const UNVERIFIED = "Couldn't confirm you're a person. Try again."
const NEEDS_JAVASCRIPT =
  'Joining needs JavaScript. Turn it on in your browser, then try again.'

type RootError = NonNullable<FieldErrors<WaitlistRequest>['root']>

// Constant, so react-hook-form applies a start's errors once rather than on every render.
const START_ERRORS: Readonly<
  Record<Start, FieldErrors<WaitlistRequest> | undefined>
> = {
  ready: undefined,
  joined: undefined,
  invalid: { email: { type: 'validate', message: NOT_AN_EMAIL } },
  failed: { root: { type: 'unreachable', message: UNREACHABLE } as RootError },
  unverified: {
    root: { type: 'unverified', message: UNVERIFIED } as RootError,
  },
  'needs-javascript': {
    root: { type: 'needs-javascript', message: NEEDS_JAVASCRIPT } as RootError,
  },
}

const post = async (request: WaitlistRequest, token: string) => {
  const body = new FormData()
  body.set('email', request.email)
  body.set(TURNSTILE_FIELD, token)
  const response = await fetch('/waitlist', {
    method: 'POST',
    body,
    headers: { Accept: 'application/json' },
  })
  return WaitlistAnswer.parse(await response.json()).result
}

const Spinner = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    aria-hidden="true"
    className="shrink-0 motion-safe:animate-spin"
  >
    <circle
      cx="8"
      cy="8"
      r="6"
      fill="none"
      stroke="currentColor"
      strokeOpacity="0.35"
      strokeWidth="2"
    />
    <path
      d="M8 2 A6 6 0 0 1 14 8"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
)

const AlertIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 16 16"
    aria-hidden="true"
    className="mt-0.5 shrink-0"
  >
    <circle
      cx="8"
      cy="8"
      r="7"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    />
    <path
      d="M8 4.5 V8.6"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    <circle cx="8" cy="11.2" r="0.95" fill="currentColor" />
  </svg>
)

const CheckIcon = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 22 22"
    aria-hidden="true"
    className="shrink-0"
  >
    <circle cx="11" cy="11" r="11" className="fill-positive" />
    <path
      d="M6.5 11.3 L9.6 14.3 L15.5 8"
      fill="none"
      className="stroke-background"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

// Module-level, so React calls it once when the element appears rather than on every render.
const focus = (element: HTMLElement | null): void => element?.focus()

/**
 * The waitlist form, in the hero and at the foot of the page. It is a plain
 * form posting to /waitlist, which a browser without JavaScript sends; with
 * JavaScript, react-hook-form checks the address with the route's own schema
 * and posts it in place.
 */
export const WaitlistForm = ({
  place,
  start = 'ready',
  email: startEmail = '',
}: {
  readonly place: Place
  readonly start?: Start
  /** The address a form without JavaScript sent, kept on its answer. */
  readonly email?: string
}) => {
  const {
    register,
    handleSubmit,
    reset,
    clearErrors,
    setError,
    getValues,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = useForm<WaitlistRequest>({
    resolver: zodResolver(WaitlistRequest),
    mode: 'onSubmit',
    reValidateMode: 'onSubmit',
    defaultValues: { email: startEmail },
    errors: START_ERRORS[start],
  })
  // A form answered without JavaScript opens on the list until "Use another email".
  const [sentBack, setSentBack] = useState(start === 'joined')
  const takeCursor = useRef(false)
  const inputId = `email-${place}`
  const noteId = `note-${place}`
  const checkId = `check-${place}`
  const [turnstile] = useState(() =>
    turnstileIn(() => document.getElementById(checkId))
  )

  const join = handleSubmit(async (request) => {
    const token = await turnstile.token()
    if (token === undefined) {
      setError('root', { type: 'unverified', message: UNVERIFIED })
      return
    }
    try {
      const result = await post(request, token)
      if (result === 'invalid')
        setError('email', { type: 'validate', message: NOT_AN_EMAIL })
      if (result === 'unverified')
        setError('root', { type: 'unverified', message: UNVERIFIED })
      if (result === 'failed')
        setError('root', { type: 'unreachable', message: UNREACHABLE })
    } catch {
      setError('root', { type: 'unreachable', message: UNREACHABLE })
    } finally {
      turnstile.reset()
    }
  })

  const again = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    takeCursor.current = true
    setSentBack(false)
    reset({ email: '' })
  }

  if (sentBack || isSubmitSuccessful) {
    const email = getValues('email')
    return (
      <div
        id={`waitlist-${place}`}
        role="status"
        className="flex max-w-[480px] items-start gap-3 rounded-xl bg-positive-soft p-4"
      >
        <CheckIcon />
        <div className="flex min-w-0 flex-col gap-1">
          <p
            ref={focus}
            tabIndex={-1}
            className="m-0 text-[16px] leading-6 font-semibold outline-none"
          >
            You&apos;re on the list
          </p>
          <p className="m-0 text-md leading-[1.5] wrap-anywhere text-muted">
            We&apos;ll email {email === '' ? 'you' : email} when your invite is
            ready. Nothing else.
          </p>
          {/* A link, so without JavaScript it still leads back to an empty form. */}
          <a
            href={`/#${place === 'hero' ? 'top' : 'join'}`}
            onClick={again}
            className="mt-1 flex min-h-8 items-center self-start text-md font-medium text-accent underline underline-offset-[3px]"
          >
            Use another email
          </a>
        </div>
      </div>
    )
  }

  const invalid = errors.email !== undefined
  const failed = errors.root !== undefined
  const note = invalid
    ? NOT_AN_EMAIL
    : failed
      ? (errors.root?.message ?? UNREACHABLE)
      : isSubmitting
        ? 'Adding you to the list…'
        : 'We only use your email to send your invite.'
  // Typing again after a problem returns the form to ready.
  const email = register('email', { onChange: () => clearErrors() })

  return (
    <form
      id={`waitlist-${place}`}
      action="/waitlist"
      method="post"
      noValidate
      onSubmit={(event) =>
        isSubmitting ? event.preventDefault() : void join(event)
      }
      className="m-0 flex max-w-[480px] flex-col"
    >
      <label htmlFor={inputId} className="sr-only">
        Email address
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          {...email}
          ref={(element) => {
            email.ref(element)
            if (element !== null && takeCursor.current) {
              takeCursor.current = false
              element.focus()
            }
          }}
          id={inputId}
          onFocus={turnstile.prepare}
          // In the HTML too, so a browser without JavaScript shows the address it sent.
          defaultValue={startEmail}
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          // Read-only rather than disabled while joining, so the field keeps the cursor.
          readOnly={isSubmitting}
          aria-disabled={isSubmitting}
          aria-invalid={invalid}
          aria-describedby={noteId}
          className={`h-12 min-w-0 flex-[1_1_220px] rounded-lg border bg-background px-3.5 text-[16px] text-foreground placeholder:text-muted aria-disabled:opacity-75 ${invalid ? 'border-danger' : 'border-muted'}`}
        />
        <button
          type="submit"
          onFocus={turnstile.prepare}
          onPointerEnter={turnstile.prepare}
          aria-disabled={isSubmitting}
          aria-busy={isSubmitting}
          className="flex h-12 cursor-pointer items-center justify-center gap-2 max-sm:w-full rounded-lg border-0 bg-accent px-5 text-base font-semibold text-accent-foreground aria-disabled:cursor-default aria-disabled:opacity-75"
        >
          {isSubmitting ? <Spinner /> : null}
          <span>
            {isSubmitting ? 'Joining…' : failed ? 'Try again' : 'Join the beta'}
          </span>
        </button>
      </div>
      {/* Holds Turnstile, which takes no room unless Cloudflare needs the visitor to act. */}
      <div id={checkId} className="data-shown:mt-2.5" />
      <div
        id={noteId}
        role="status"
        aria-live="polite"
        className={`mt-2.5 flex min-h-5 items-start gap-2 text-sm leading-[1.5] ${invalid || failed ? 'text-danger' : 'text-muted'}`}
      >
        {invalid || failed ? <AlertIcon /> : null}
        <span>{note}</span>
      </div>
    </form>
  )
}
