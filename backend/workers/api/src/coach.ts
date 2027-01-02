import { routePath } from 'hono/route'
import { BadRequestError } from '@anthropic-ai/sdk'
import {
  AskCoach,
  CoachEnding,
  CoachEvent,
  type CoachStopped,
  errorIdentity,
} from '@repo/contracts'
import * as Sentry from '@sentry/cloudflare'
import type { Context } from 'hono'
import { streamSSE } from 'hono/streaming'
import { z } from 'zod'

import { agreedToCoach, whyNoAccess } from '@/domain/contexts/athletes'
import {
  askCoach,
  callsTheModel,
  claudeClient,
  ClearingRefused,
  SpendNearCap,
  stopCoach,
  ToolFailed,
} from '@/domain/contexts/coaching'
import { launchSettingsOf } from '@/domain/platform/launch'
import { log, OBJECTIVE_EVENTS } from '@/domain/platform/log'
import { ROUTE_CONTEXT } from '@/domain/platform/sentry'

import {
  asSignedInAthlete,
  athleteFieldsOf,
  rateLimited,
  SERVICE,
  spends,
  type V1,
} from './requests'

// Anthropic's error body, { type: 'error', error: { type, message } }, as the AI Gateway passes it on.
const refusalOf = (body: unknown): string => {
  const inner =
    typeof body === 'object' && body !== null && 'error' in body
      ? body.error
      : undefined
  const message =
    typeof inner === 'object' && inner !== null && 'message' in inner
      ? inner.message
      : undefined
  return typeof message === 'string' ? message.slice(0, 300) : 'no message'
}

const reportCoachFault = (error: unknown, pattern: string) => {
  log({
    service: SERVICE,
    event: 'coach failed',
    // The tool goes in a field of its own, so the cause keeps every layer errorIdentity names.
    ...(error instanceof ToolFailed
      ? { tool: error.tool, reason: errorIdentity(error.cause) }
      : { reason: errorIdentity(error) }),
    // The model's own words for a request it refused, which name a part of the request, such as messages.5.content.1, never what the Athlete wrote.
    ...(error instanceof BadRequestError
      ? { refusal: refusalOf(error.error) }
      : {}),
  })
  Sentry.captureException(error, {
    contexts: { [ROUTE_CONTEXT]: { pattern } },
  })
}

/*
 * One message to the Coach, answered as a stream of server-sent events, each
 * a CoachEvent, as @repo/contracts describes. Every read and write takes a
 * connection and a short transaction of its own as the signed-in Athlete, so
 * none is held while the model thinks.
 */
export const answerCoachMessage = async (c: Context<V1>) => {
  const message = AskCoach.safeParse(await c.req.json().catch(() => null))
  if (!message.success) return c.json({ error: 'invalid message' }, 400)
  // Nothing reaches Anthropic until the Athlete turned the Coach on.
  const { agreed, noAccess } = await asSignedInAthlete(c, async (athlete) => ({
    agreed: await agreedToCoach(athlete),
    noAccess: await whyNoAccess(athlete, launchSettingsOf(c.env)),
  }))
  if (!agreed) return c.json({ error: 'coach off' }, 403)
  const takesTurn = await callsTheModel(
    (work) => asSignedInAthlete(c, work),
    message.data.id
  )
  // An answer already kept is the Athlete's own, so only a new one is refused.
  if (takesTurn && noAccess !== undefined)
    return c.json({ error: noAccess }, 402)
  // Each message can call the model several times, so 10 a minute is a chat's pace; waiting on one already asked spends none of it.
  if (takesTurn && !(await spends(c, 'COACH_LIMIT')))
    return rateLimited(c, 'COACH_LIMIT')
  const pattern = routePath(c)
  // Faults are caught inside, since streamSSE's own handler would send the error's message to the phone.
  return streamSSE(c, async (stream) => {
    let written = Promise.resolve()
    const emit = (event: CoachEvent) => {
      const data = JSON.stringify(CoachEvent.parse(event))
      written = written.then(() => stream.writeSSE({ event: event.type, data }))
    }
    let outcome: CoachEnding | 'stopped'
    try {
      const answering = askCoach(
        (work) => asSignedInAthlete(c, work),
        {
          claude: claudeClient(
            {
              url: c.env.CLAUDE_URL,
              gatewayToken: c.env.AI_GATEWAY_TOKEN,
            },
            undefined,
            // The call is sent again without clearing, so the turn goes on, but every later one in the Conversation pays for it until this is fixed.
            () => {
              log({ service: SERVICE, event: 'coach clearing refused' })
              Sentry.captureException(new ClearingRefused(), {
                contexts: { [ROUTE_CONTEXT]: { pattern } },
              })
            }
          ),
          // Names no one: the alert says only that someone is close to their Spend Cap.
          nearCap: () => {
            log({ service: SERVICE, event: 'coach spend near cap' })
            Sentry.captureException(new SpendNearCap(), {
              contexts: { [ROUTE_CONTEXT]: { pattern } },
            })
          },
          // The paths of what was wrong, never the values, which the Athlete's words may have shaped.
          rejected: (tool, paths) =>
            log({
              service: SERVICE,
              event: 'coach tool input rejected',
              tool,
              reason: paths.join(', '),
            }),
          // Counts and the effort only, so a turn's cost shows without anything it said.
          used: ({ outcome: turnOutcome, ...use }) =>
            log({
              service: SERVICE,
              event: 'coach turn used',
              reason: turnOutcome,
              ...use,
            }),
          failed: (error) => reportCoachFault(error, pattern),
        },
        message.data,
        emit
      )
      // A phone that loses its signal mid-answer stops the request; this keeps the turn going for as long as Cloudflare allows after, so it can still settle.
      c.executionCtx.waitUntil(answering.catch(() => {}))
      outcome = await answering
    } catch (error) {
      reportCoachFault(error, pattern)
      emit({ type: 'done', outcome: 'failed' })
      outcome = 'failed'
    }
    await written
    // Once per turn: a request that waits on another's answer, or reads one kept, takes none.
    if (takesTurn)
      log({
        service: SERVICE,
        event: OBJECTIVE_EVENTS.coachAnswered,
        outcome,
        ...athleteFieldsOf(c),
      })
  })
}

/** Stops the Coach answering a message, as the Athlete asked; a message of another Athlete's is simply not found. */
export const stopCoachMessage = async (c: Context<V1>) => {
  const id = z.uuid().safeParse(c.req.param('id'))
  if (!id.success) return c.json({ error: 'invalid message' }, 400)
  const stopped = await stopCoach((work) => asSignedInAthlete(c, work), id.data)
  return c.json({ stopped } satisfies z.infer<typeof CoachStopped>)
}
