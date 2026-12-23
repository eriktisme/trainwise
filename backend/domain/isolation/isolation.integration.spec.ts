import { startTestEnvironment } from '@evandam93/dev-env'
import { beforeAll, describe, expect, it } from 'vitest'

import { signIn, someRealAthletes } from '@/domain/contexts/athletes'
import { connect } from '@/domain/db/connection'
import { type LocalDatabase, migratedDatabase } from '@/tests/database'
import { asOwner } from '@/tests/jobs'

import { checkIsolation, type ProbedLogin } from './index'

let database: LocalDatabase
let logins: readonly ProbedLogin[]

const signUp = async (userId: string): Promise<void> => {
  const api = await connect(database.workerUrl)
  await api.asUser(userId, (user) => signIn(user)).finally(api.close)
}

const check = async (login?: string) => {
  const jobs = await connect(database.jobsUrl, { login: 'jobs' })
  const athletes = await someRealAthletes(jobs, 8).finally(jobs.close)
  return checkIsolation(
    athletes,
    logins.filter((each) => login === undefined || each.login === login)
  )
}

const verdicts = ({ logins: reports }: Awaited<ReturnType<typeof check>>) =>
  Object.fromEntries(reports.map(({ login, verdict }) => [login, verdict]))

beforeAll(async () => {
  const environment = await startTestEnvironment('backend', { with: [] })
  database = await migratedDatabase(environment)
  logins = [
    {
      login: 'api',
      open: () => connect(database.workerUrl),
      seesTheNamed: true,
    },
    {
      login: 'console',
      open: () => connect(database.consoleUrl, { login: 'console' }),
      seesTheNamed: true,
    },
    {
      login: 'health',
      open: () =>
        connect(database.consoleHealthUrl, { login: 'console-health' }),
      seesTheNamed: false,
    },
  ]
  await signUp('user_first')
})

describe('the isolation check', () => {
  it('cannot tell with one Athlete, and passes every login with two', async () => {
    const alone = await check()
    await signUp('user_second')
    const together = await check()

    expect(alone.verdict).toBe('not enough to tell')
    expect(verdicts(together)).toEqual({
      api: 'pass',
      console: 'pass',
      health: 'pass',
    })
    expect(together.verdict).toBe('pass')
  })

  // A default on the login stands in for a name that outlived its transaction.
  it.each([
    ['api', 'trainwise_worker', 'app.user_id', 'user_first'],
    ['console', 'trainwise_console', 'app.console_user_id', 'user_first'],
    ['health', 'trainwise_console_health', 'app.console_operator', 'someone'],
  ])(
    'fails the %s login when a transaction begins with someone named',
    async (login, role, setting, value) => {
      await asOwner(
        database.ownerUrl,
        `alter role ${role} set ${setting} = '${value}'`
      )
      const report = await check(login).finally(() =>
        asOwner(database.ownerUrl, `alter role ${role} reset ${setting}`)
      )

      expect(report.verdict).toBe('fail')
      expect(verdicts(report)).toEqual({ [login]: 'fail' })
    }
  )

  it("fails when one table shows everyone's rows", async () => {
    const security = (state: 'enable' | 'disable') =>
      asOwner(
        database.ownerUrl,
        `alter table athletes.athlete_profiles ${state} row level security`
      )
    await security('disable')
    const report = await check('api').finally(() => security('enable'))

    expect(verdicts(report)).toEqual({ api: 'fail' })
    expect(report.logins[0]?.namesLeftBehind).toBe(0)
  })
})
