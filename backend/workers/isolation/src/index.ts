import { errorIdentity } from '@repo/contracts'
import { WorkflowEntrypoint, type WorkflowStep } from 'cloudflare:workers'

import { someRealAthletes } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import {
  checkIsolation,
  type IsolationReport,
  MOST_ATHLETES,
} from '@/domain/isolation'

// Deployed, each login goes through the Hyperdrive its own Worker uses; locally the URLs are the same logins.
type IsolationEnv = Env & {
  readonly JOBS_HYPERDRIVE?: Hyperdrive
  readonly API_HYPERDRIVE?: Hyperdrive
  readonly CONSOLE_HYPERDRIVE?: Hyperdrive
  readonly CONSOLE_HEALTH_HYPERDRIVE?: Hyperdrive
}

const check = async (env: IsolationEnv): Promise<IsolationReport> => {
  const jobs = await connect(
    env.JOBS_HYPERDRIVE?.connectionString ?? env.JOBS_DATABASE_URL,
    { login: 'jobs' }
  )
  const athletes = await someRealAthletes(jobs, MOST_ATHLETES).finally(
    jobs.close
  )
  const api = env.API_HYPERDRIVE?.connectionString ?? env.API_DATABASE_URL
  const support =
    env.CONSOLE_HYPERDRIVE?.connectionString ?? env.CONSOLE_DATABASE_URL
  const health =
    env.CONSOLE_HEALTH_HYPERDRIVE?.connectionString ??
    env.CONSOLE_HEALTH_DATABASE_URL
  return checkIsolation(athletes, [
    { login: 'API', open: () => connect(api), seesTheNamed: true },
    {
      login: 'console',
      open: () => connect(support, { login: 'console' }),
      seesTheNamed: true,
    },
    {
      login: 'console health data',
      open: () => connect(health, { login: 'console-health' }),
      seesTheNamed: false,
    },
  ])
}

/**
 * Started by hand from the Cloudflare account, as backend/README.md describes
 * under Checking that athletes stay apart. It takes no input, and ends
 * Completed only on a pass.
 */
export class IsolationCheck extends WorkflowEntrypoint<IsolationEnv> {
  override async run(
    _event: unknown,
    step: WorkflowStep
  ): Promise<IsolationReport> {
    // One step, since Cloudflare keeps what each answers and only counts may be kept.
    const report = await step.do(
      'check',
      { retries: { limit: 0, delay: 0 }, timeout: '5 minutes' },
      () =>
        check(this.env).catch((error: unknown) => {
          // Cloudflare keeps the message too, and a database error's holds its parameters.
          throw new Error(`The check broke: ${errorIdentity(error)}`)
        })
    )
    if (report.verdict !== 'pass') throw new Error(report.verdict)
    return report
  }
}

export default {
  // For the local environment's readiness check; deployed, the Worker has no URL.
  fetch: (request) =>
    new URL(request.url).pathname === '/health'
      ? Response.json({ status: 'ok' })
      : new Response(null, { status: 404 }),
} satisfies ExportedHandler<IsolationEnv>
