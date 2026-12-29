import { v7 as uuidv7 } from 'uuid'
import { describe, expect, it } from 'vitest'

import type { GoalEvent, PlanInput } from '@/domain/engine'

import { keyedWorkoutsOf } from '../domain/workouts'
import type { Proposal, ProposalAnswer } from '../domain/proposal'
import {
  ACCEPTED,
  daysBefore,
  keptIdOf,
  type SeasonPlanVersion,
} from '../domain/season-plan'
import { declinesInMemory } from '@/tests/declines'

import type { ApprovalPorts, ProposalPorts } from './ports'
import { approveProposal, draftProposal } from './proposals'
import {
  approveSeasonPlan,
  declineSeasonPlan,
  draftSeasonPlan,
  historyMayHaveMoved,
  redraftSeasonPlan,
} from './season-plans'

const NOW = new Date('2027-01-04T09:00:00Z')

const inputOn = (
  startsOn: string,
  hoursPerWeek = 6,
  goalEvents: readonly GoalEvent[] = [],
  recentActivities: PlanInput['recentActivities'] = [
    { on: '2026-12-29', sport: 'running', trainingLoad: 60 },
  ]
): PlanInput => ({
  startsOn,
  goalEvents,
  availability: {
    hoursPerWeek,
    preferredDays: [
      { day: 'tuesday', times: ['evening'] },
      { day: 'saturday', times: ['morning'] },
    ],
    doubleDays: [],
    gymAccess: false,
  },
  interruptions: [],
  thresholds: [],
  recentActivities,
})

const EMPTY = { engineVersion: '', startsOn: '', phases: [], tradeOffs: [] }

const inMemory = () => {
  const versions: SeasonPlanVersion[] = []
  const approved: string[] = []
  let hours: number | null = 6
  let goalEvents: readonly GoalEvent[] = []
  let activities: PlanInput['recentActivities'] | undefined
  let clock = NOW.getTime()
  let today = '2027-01-05'
  const current = () =>
    versions.find((each) => each.id === approved.at(-1)) ?? null
  // Days after today holding a Workout an Activity carried out.
  const done: string[] = []
  const daysOf = (dates: readonly string[]) => {
    const plan = current()?.plan
    if (plan === undefined) return []
    const keyed = keyedWorkoutsOf(plan)
    return dates.map((date) => ({
      date,
      workouts: keyed.filter(({ workout }) => workout.date === date),
    }))
  }
  const proposals: (Proposal & { answer: ProposalAnswer | null })[] = []
  const byProposal = new Set<string>()
  const declines = declinesInMemory(versions, byProposal)
  let trained = false
  let share: number | null = null
  // This share of the load the first Version held before a day.
  const trainedBefore = (day: string, of: number) =>
    keyedWorkoutsOf(versions[0]?.plan ?? EMPTY).flatMap(({ workout: w }) =>
      w.kind === 'goal-event' || w.date >= day
        ? []
        : [{ on: w.date, sport: w.sport, trainingLoad: w.trainingLoad * of }]
    )
  const ports: ApprovalPorts & ProposalPorts = {
    todayDone: async () => trained,
    setHoursPerWeek: async () => {},
    takeDayOutOfInterruption: async () => {},
    proposals: {
      find: async (id) => proposals.find((each) => each.id === id) ?? null,
      add: async (proposal) => {
        proposals.push({ ...proposal, draftedAt: new Date(0), answer: null })
      },
      waiting: async (id) =>
        proposals.filter((each) => each.draftedAgainstId === id),
      answer: async (id, answer, versionId) => {
        if (versionId !== null) byProposal.add(versionId)
        const found = proposals.find((each) => each.id === id)
        if (found !== undefined) found.answer = answer
      },
    },
    seasonPlans: {
      lock: async () => {},
      ...declines,
      find: async (id) => versions.find((each) => each.id === id) ?? null,
      current: async () => current(),
      newest: async () => versions.at(-1) ?? null,
      add: async (version) => {
        versions.push({ ...version, draftedAt: new Date((clock += 1000)) })
      },
      approve: async (id) => {
        approved.push(id)
      },
    },
    inputFor: async (startsOn) =>
      hours === null
        ? null
        : inputOn(
            startsOn,
            hours,
            goalEvents,
            share === null ? activities : trainedBefore(startsOn, share)
          ),
    now: () => new Date((clock += 1000)),
    // Tuesday, the day after the Drafts' first, which the first Season Plan runs on.
    today: async () => today,
    // The current Version decides every day, as when only it was approved before.
    daysPlanned: async (from, until) => {
      const dates = []
      for (let day = from; day <= until; day = daysBefore(day, -1))
        dates.push(day)
      return daysOf(dates)
    },
    daysDoneAfter: async () => daysOf(done),
  }
  return {
    ports,
    versions,
    approved,
    done,
    setHours: (to: number | null) => {
      hours = to
    },
    setGoalEvents: (to: readonly GoalEvent[]) => {
      goalEvents = to
    },
    importActivity: () => {
      activities = [
        { on: '2026-12-29', sport: 'running', trainingLoad: 60 },
        { on: '2027-01-03', sport: 'cycling', trainingLoad: 80 },
      ]
    },
    trainToday: () => {
      trained = true
    },
    setToday: (to: string) => {
      today = to
      clock = Date.parse(`${to}T09:00:00Z`)
    },
    setActivities: (to: PlanInput['recentActivities']) => {
      activities = to
    },
    setTrained: (to: number) => {
      share = to
    },
    advanceDays: (days: number) => {
      clock += days * 24 * 60 * 60 * 1000
    },
  }
}

const draft = (startsOn = '2027-01-04') => ({ id: uuidv7(), startsOn })

const race = (
  id: string,
  date: string,
  distanceMeters = 10_000
): GoalEvent => ({
  id,
  name: id,
  date,
  sport: 'running',
  distanceMeters,
  priority: 'A',
  minimumTarget: { kind: 'finish' },
  stretchTarget: null,
})

describe('drafting a Season Plan', () => {
  it('keeps a Draft made from the same ID once, however often it is asked for', async () => {
    const { ports, versions } = inMemory()
    const first = draft()

    await draftSeasonPlan(ports, first)
    await draftSeasonPlan(ports, first)

    expect(versions.map(({ id }) => id)).toEqual([first.id])
  })

  it('is refused while the Athlete has no Availability', async () => {
    const { ports, versions, setHours } = inMemory()
    setHours(null)

    const answer = await draftSeasonPlan(ports, draft())

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'no availability',
    })
    expect(versions).toEqual([])
  })

  it('leaves out a Goal Event more than two years ahead, such as one an older API kept', async () => {
    const { ports, versions, setGoalEvents } = inMemory()
    setGoalEvents([
      race('near', '2028-10-10', 42_195),
      race('far', '2031-10-10', 42_195),
    ])

    await draftSeasonPlan(ports, draft())

    const lastDay = versions[0]?.plan.phases.at(-1)?.endsOn ?? ''
    expect(versions[0]?.input.goalEvents.map(({ id }) => id)).toEqual(['near'])
    expect(lastDay < '2029-01-04').toBe(true)
  })

  it('never plans a day already past everywhere, for a Draft made offline days ago', async () => {
    const { ports, versions } = inMemory()

    await draftSeasonPlan(ports, draft('2026-12-20'))

    expect(versions[0]?.input.startsOn).toBe('2027-01-03')
  })

  it('never plans a day that is not yet today anywhere, for a phone clock set ahead', async () => {
    const { ports, versions } = inMemory()

    await draftSeasonPlan(ports, draft('2027-01-09'))

    expect(versions[0]?.input.startsOn).toBe('2027-01-04')
  })
})

const redraft = () => ({ id: uuidv7() })

describe('drafting a Season Plan again after a change', () => {
  it('drafts only when the engine would read something new', async () => {
    const { ports, versions, setHours } = inMemory()
    await draftSeasonPlan(ports, draft())

    const same = await redraftSeasonPlan(ports, redraft())
    setHours(8)
    const changed = await redraftSeasonPlan(ports, redraft())

    expect(same).toBe('unchanged')
    expect(changed).toEqual({ status: 'accepted' })
    expect(
      versions.map(({ input }) => input.availability.hoursPerWeek)
    ).toEqual([6, 8])
  })

  it('leaves an Athlete without any Version to ask for their first', async () => {
    const { ports, versions } = inMemory()

    const answer = await redraftSeasonPlan(ports, redraft())

    expect(answer).toBe('no season plan yet')
    expect(versions).toEqual([])
  })

  it('leaves a Draft holding the change in place, such as the one the phone asks for right after it, though an Activity was imported since', async () => {
    const { ports, versions, setHours, importActivity } = inMemory()
    setHours(8)
    const theirs = draft()
    await draftSeasonPlan(ports, theirs)
    importActivity()

    const answer = await redraftSeasonPlan(ports, redraft())

    expect(answer).toBe('unchanged')
    expect(versions.map(({ id }) => id)).toEqual([theirs.id])
  })

  it('brings an Activity synced late into an approved Version, with no Draft waiting', async () => {
    const { ports, versions, importActivity } = inMemory()
    const theirs = draft()
    await draftSeasonPlan(ports, theirs)
    await approveSeasonPlan(ports, theirs.id)
    importActivity()

    const asked = await historyMayHaveMoved(ports, '2027-01-03')
    const answer = await redraftSeasonPlan(ports, redraft())

    expect(asked).toBe(true)
    expect(answer).toEqual(ACCEPTED)
    expect(versions.at(-1)?.input.recentActivities).toHaveLength(2)
  })

  it('asks for no redraft while a Draft waits, or for an Activity on the first day or after', async () => {
    const { ports } = inMemory()
    const theirs = draft()
    await draftSeasonPlan(ports, theirs)
    const waiting = await historyMayHaveMoved(ports, '2027-01-03')
    await approveSeasonPlan(ports, theirs.id)

    expect(waiting).toBe(false)
    expect(await historyMayHaveMoved(ports, '2027-01-04')).toBe(false)
  })

  const runs = (...days: string[]) =>
    days.map((on) => ({ on, sport: 'running' as const, trainingLoad: 40 }))

  // A Version stored before #420 holds UTC days; its first day here is 2027-01-04, so history opens on 2026-11-30.
  it.each([
    [
      'two runs west of UTC',
      runs('2026-12-29', '2026-12-30'),
      runs('2026-12-28', '2026-12-29'),
      false,
    ],
    [
      'two runs east of UTC',
      runs('2026-12-29', '2026-12-30'),
      runs('2026-12-30', '2026-12-31'),
      false,
    ],
    [
      'a run west of UTC leaving the opening day',
      runs('2026-11-30', '2026-12-29'),
      runs('2026-12-28'),
      false,
    ],
    [
      'a run east of UTC reaching the opening day',
      runs('2026-12-29'),
      runs('2026-11-30', '2026-12-30'),
      false,
    ],
    [
      'one run moved a day while another stays',
      runs('2026-12-20', '2026-12-29'),
      runs('2026-12-20', '2026-12-28'),
      true,
    ],
  ])(
    'for history dated in UTC, with %s, drafts only for a real change',
    async (_, stored, own, drafts) => {
      const { ports, versions, setActivities } = inMemory()
      setActivities(stored)
      const theirs = draft()
      await draftSeasonPlan(ports, theirs)
      await approveSeasonPlan(ports, theirs.id)
      setActivities(own)

      await redraftSeasonPlan(ports, redraft())

      expect(versions.length > 1).toBe(drafts)
    }
  )

  it('drafts nothing for the days passing alone', async () => {
    const { ports, versions, advanceDays } = inMemory()
    await draftSeasonPlan(ports, draft())
    advanceDays(3)

    const answer = await redraftSeasonPlan(ports, redraft())

    expect(answer).toBe('unchanged')
    expect(versions).toHaveLength(1)
  })

  it("keeps the newest Version's first day while it is still today somewhere, then plans from the Athlete's own today, a day behind UTC's", async () => {
    const { ports, versions, setHours, advanceDays } = inMemory()
    // The Athlete's own today, a day behind UTC's.
    await draftSeasonPlan(ports, draft('2027-01-03'))
    setHours(8)
    await redraftSeasonPlan(ports, redraft())
    // 09:00 on 6 January in UTC, still the evening of the 5th in Honolulu, where the Athlete is.
    advanceDays(2)
    setHours(9)
    await redraftSeasonPlan(ports, redraft())

    expect(versions.map(({ input }) => input.startsOn)).toEqual([
      '2027-01-03',
      '2027-01-03',
      '2027-01-05',
    ])
  })
})

describe('approving a Season Plan', () => {
  it('makes the newest Draft current, and leaves the Version it replaces as it was', async () => {
    const { ports, versions, approved, setHours } = inMemory()
    const first = draft()
    await draftSeasonPlan(ports, first)
    await approveSeasonPlan(ports, first.id)
    const before = structuredClone(versions[0])
    setHours(8)
    const second = draft()
    await draftSeasonPlan(ports, second)

    const answer = await approveSeasonPlan(ports, second.id)

    expect(answer).toEqual({ status: 'accepted' })
    expect(approved).toEqual([first.id, second.id])
    expect(versions[1]?.basedOnId).toBe(first.id)
    expect(versions[0]).toEqual(before)
  })

  // A Season Plan of six hours approved, then a Draft of one, which plans nothing on Tuesday the 5th, today.
  const approveLighter = async (
    meanwhile: (memory: ReturnType<typeof inMemory>) => void
  ) => {
    const memory = inMemory()
    const [first, second] = [draft(), draft()]
    await draftSeasonPlan(memory.ports, first)
    await approveSeasonPlan(memory.ports, first.id)
    // Today begun, so approving keeps it, whatever the Draft makes of it.
    memory.trainToday()
    memory.setHours(1)
    await draftSeasonPlan(memory.ports, second)
    meanwhile(memory)
    await approveSeasonPlan(memory.ports, second.id)
    const again = await approveSeasonPlan(memory.ports, second.id)
    return { ...memory, first, second, again, newest: memory.versions.at(-1) }
  }

  it('drafts again on top of the Version keeping today when the inputs moved on since the Draft, as pain reported meanwhile does', async () => {
    const { approved, first, second, again, newest } = await approveLighter(
      ({ setHours }) => setHours(2)
    )

    expect(again).toEqual(ACCEPTED)
    expect(approved).toEqual([first.id, keptIdOf(second.id)])
    expect(newest).toMatchObject({
      basedOnId: keptIdOf(second.id),
      input: { availability: { hoursPerWeek: 2 } },
    })
  })

  it("keeps today's Workouts, moving their Week's load and minutes, and drafts nothing more when only days passed", async () => {
    const { newest, second, versions } = await approveLighter(
      ({ advanceDays }) => advanceDays(2)
    )
    const firstWeek = (at: number) => versions[at]?.plan.phases[0]?.weeks[0]
    const tuesday = firstWeek(0)?.workouts.find(
      (w) => w.date === '2027-01-05'
    ) as { trainingLoad: number; minutes: number }

    expect(newest?.id).toBe(keptIdOf(second.id))
    expect(firstWeek(2)).toMatchObject({
      trainingLoad: (firstWeek(1)?.trainingLoad ?? 0) + tuesday.trainingLoad,
      minutes: (firstWeek(1)?.minutes ?? 0) + tuesday.minutes,
    })
  })

  it('keeps only the reasons of a Week that still hold once today is kept, as what it aims for, not what the Draft filled it with', async () => {
    const { newest, versions } = await approveLighter(() => {})
    const codesOf = (at: SeasonPlanVersion | undefined) =>
      at?.plan.phases[0]?.weeks[0]?.reasons.map(({ code }) => code)

    expect(codesOf(versions[1])).toContain('hard-share-capped')
    expect(codesOf(newest)).toEqual([
      'no-recent-training',
      'progression',
      'ramp-capped',
    ])
  })

  it('approves a Draft whose first day is after today as it is', async () => {
    const { ports, approved, advanceDays } = inMemory()
    const [first, later] = [draft(), draft('2027-01-06')]
    await draftSeasonPlan(ports, first)
    await approveSeasonPlan(ports, first.id)
    // So the phone's Wednesday is already today somewhere.
    advanceDays(2)
    await draftSeasonPlan(ports, later)

    await approveSeasonPlan(ports, later.id)

    expect(approved).toEqual([first.id, later.id])
  })

  it('keeps a later day whole when a Workout on it was done, as one an Activity replaced', async () => {
    const { versions, newest } = await approveLighter(({ done }) =>
      done.push('2027-01-09')
    )
    const saturday = (at: SeasonPlanVersion | undefined) =>
      keyedWorkoutsOf(at?.plan ?? EMPTY)
        .filter(({ workout }) => workout.date === '2027-01-09')
        .map(({ key, workout }) => JSON.stringify({ ...workout, key }))

    expect(saturday(newest)).toEqual(saturday(versions[0]))
  })

  it('drafts on top of the Draft approved when an Activity synced late while it waited', async () => {
    const { ports, versions, approved, importActivity } = inMemory()
    const theirs = draft()
    await draftSeasonPlan(ports, theirs)
    importActivity()

    await approveSeasonPlan(ports, theirs.id)

    expect(approved).toEqual([theirs.id])
    expect(versions.at(-1)).toMatchObject({ basedOnId: theirs.id })
    expect(versions.at(-1)?.input.recentActivities).toHaveLength(2)
  })

  it('accepts approving the current Season Plan again and changes nothing', async () => {
    const { ports, approved } = inMemory()
    const first = draft()
    await draftSeasonPlan(ports, first)
    await approveSeasonPlan(ports, first.id)

    const again = await approveSeasonPlan(ports, first.id)

    expect(again).toEqual({ status: 'accepted' })
    expect(approved).toEqual([first.id])
  })

  it('refuses a Draft made before another Version was approved', async () => {
    const { ports, approved } = inMemory()
    const older = draft()
    const newer = draft()
    await draftSeasonPlan(ports, older)
    await draftSeasonPlan(ports, newer)
    await approveSeasonPlan(ports, newer.id)

    const answer = await approveSeasonPlan(ports, older.id)

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'season plan moved on',
      message: expect.any(String),
    })
    expect(approved).toEqual([newer.id])
  })

  it('refuses a Draft a newer one has replaced', async () => {
    const { ports, approved } = inMemory()
    const older = draft()
    await draftSeasonPlan(ports, older)
    await draftSeasonPlan(ports, draft())

    const answer = await approveSeasonPlan(ports, older.id)

    expect(answer).toMatchObject({ status: 'refused', reason: 'newer draft' })
    expect(approved).toEqual([])
  })

  it('refuses a Version the Athlete does not have', async () => {
    const { ports } = inMemory()

    const answer = await approveSeasonPlan(ports, uuidv7())

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'season plan not found',
    })
  })

  it('keeps the recovery Week rhythm of the Weeks trained when a Draft bringing a race earlier is approved weeks late', async () => {
    const memory = inMemory()
    const { ports, versions, approved } = memory
    const inForce: { from: string; id: string }[] = []
    // Approves the newest Draft on a day, and the one its approval drafted on top, as an Athlete approving all would.
    const approveOn = async (day: string) => {
      memory.setToday(day)
      for (let i = 0; i < 2 && versions.at(-1)?.id !== approved.at(-1); i++) {
        await approveSeasonPlan(ports, versions.at(-1)?.id ?? '')
        inForce.push({ from: day, id: approved.at(-1) ?? '' })
      }
    }
    const season = race('season', '2027-06-20')
    memory.setGoalEvents([season])
    await draftSeasonPlan(ports, draft())
    await approveOn('2027-01-05')
    memory.setToday('2027-01-06')
    memory.setGoalEvents([season, race('earlier', '2027-02-07')])
    await redraftSeasonPlan(ports, { id: uuidv7() })
    memory.setToday('2027-02-17')
    await approveSeasonPlan(ports, versions.at(-1)?.id ?? '')
    inForce.push({ from: '2027-02-17', id: approved.at(-1) ?? '' })
    // A Proposal approved meanwhile, which keeps Saturday's Workout as it is, drafts again on top of its Version.
    const kept = versions.find(({ id }) => id === approved.at(-1))
    const saturday = keyedWorkoutsOf(kept!.plan).find(
      ({ workout }) => workout.date === '2027-02-20'
    )!
    const proposal = { id: uuidv7(), reasons: [] }
    await draftProposal(ports, {
      ...proposal,
      changes: [{ before: saturday.key, after: saturday.workout }],
    })
    expect(await approveProposal(ports, proposal.id)).toEqual(ACCEPTED)
    inForce.push({ from: '2027-02-17', id: approved.at(-1) ?? '' })
    await approveOn('2027-02-17')
    memory.setToday('2027-03-01')
    memory.setHours(7)
    await redraftSeasonPlan(ports, { id: uuidv7() })
    await approveOn('2027-03-01')

    // Each Week as the Version in force on its Sunday holds it, as the season is lived.
    let row = 0
    let most = 0
    for (
      let monday = '2027-01-04';
      monday < '2027-04-26';
      monday = daysBefore(monday, -7)
    ) {
      const sunday = daysBefore(monday, -6)
      const id = inForce.findLast(({ from }) => from <= sunday)?.id
      const week = versions
        .find((each) => each.id === id)
        ?.plan.phases.flatMap(({ weeks }) => weeks)
        .find(({ startsOn }) => startsOn === monday)
      const loading =
        week?.kind === 'loading' &&
        !week.reasons.some(({ code }) => code === 'rest-already-taken')
      row = loading ? row + 1 : 0
      most = Math.max(most, row)
    }
    expect(most).toBeLessThanOrEqual(3)
  })

  // A Draft for a race entered on the 6th, approved on the 14th of February by an Athlete who trained this share of their plan until then.
  const approveInFebruary = async (share: number) => {
    const memory = inMemory()
    const { ports, versions, setGoalEvents, setToday } = memory
    const season = race('season', '2027-06-20')
    setGoalEvents([season])
    const first = draft()
    await draftSeasonPlan(ports, first)
    await approveSeasonPlan(ports, first.id)
    memory.setTrained(share)
    setToday('2027-01-06')
    setGoalEvents([season, race('entered', '2027-04-18')])
    const waiting = uuidv7()
    await redraftSeasonPlan(ports, { id: waiting })
    setToday('2027-02-14')
    const answer = await approveSeasonPlan(ports, waiting)
    return { ...memory, first, waiting, answer, newest: versions.at(-1) }
  }

  it('accepts a Draft that waited as it is when what it plans still fits the training done', async () => {
    const { answer, approved, first, waiting, newest } =
      await approveInFebruary(1)

    expect(answer).toEqual(ACCEPTED)
    expect(approved).toEqual([first.id, keptIdOf(waiting)])
    expect(newest?.id).toBe(keptIdOf(waiting))
  })

  it('refuses a Draft that waited, and offers one made today', async () => {
    const memory = await approveInFebruary(0.4)
    const { ports, answer, approved, first, newest } = memory

    expect(answer).toMatchObject({
      status: 'refused',
      reason: 'draft waited too long',
      keepsWrites: true,
    })
    expect(approved).toEqual([first.id])
    expect(newest).toMatchObject({
      basedOnId: first.id,
      input: { startsOn: '2027-02-14' },
    })

    expect(await approveSeasonPlan(ports, newest?.id ?? '')).toEqual(ACCEPTED)
  })
})

describe('a first plan that waited', () => {
  it.each([
    { answered: 'accepted', goalEvents: [] },
    { answered: 'refused', goalEvents: [race('spring', '2027-05-02')] },
  ])(
    'counts none of the Weeks before it as trained by it, $answered or drafted again',
    async ({ answered, goalEvents }) => {
      const { ports, versions, ...memory } = inMemory()
      memory.setActivities([])
      memory.setGoalEvents(goalEvents)
      const first = draft()
      await draftSeasonPlan(ports, first)
      memory.setToday('2027-01-25')

      const { status } = await approveSeasonPlan(ports, first.id)
      memory.setHours(5)
      await redraftSeasonPlan(ports, { id: uuidv7() })

      expect(status).toBe(answered)
      const since = versions.filter(
        ({ input }) => input.startsOn === '2027-01-25'
      )
      expect(since.length).toBeGreaterThan(0)
      for (const { input } of since)
        expect(input.loadingWeeksBefore).toBeUndefined()
    }
  )
})

describe('declining a Draft', () => {
  // A plan in force, then a Draft from more hours that the Athlete declines.
  const declined = async () => {
    const memory = inMemory()
    const first = draft()
    await draftSeasonPlan(memory.ports, first)
    await approveSeasonPlan(memory.ports, first.id)
    memory.setHours(8)
    const drafted = redraft()
    await redraftSeasonPlan(memory.ports, drafted)
    const answer = await declineSeasonPlan(memory.ports, drafted.id)
    return { ...memory, first, drafted, answer }
  }

  it('keeps the plan, refuses to approve the Draft afterwards, and never declines the plan in force or a first plan', async () => {
    const { ports, approved, first, drafted, answer } = await declined()
    const fresh = inMemory()
    const only = draft()
    await draftSeasonPlan(fresh.ports, only)

    expect([answer, await declineSeasonPlan(ports, drafted.id)]).toEqual([
      ACCEPTED,
      ACCEPTED,
    ])
    expect(await approveSeasonPlan(ports, drafted.id)).toMatchObject({
      reason: 'season plan declined',
    })
    expect(approved).toEqual([first.id])
    expect(await declineSeasonPlan(ports, first.id)).toMatchObject({
      reason: 'season plan approved',
    })
    expect(await declineSeasonPlan(fresh.ports, only.id)).toMatchObject({
      reason: 'no season plan to keep',
    })
  })

  it('offers nothing again for a synced Activity or an undone change, and drafts it with the next change', async () => {
    const {
      ports,
      versions,
      drafted,
      importActivity,
      setHours,
      setGoalEvents,
    } = await declined()

    importActivity()
    const synced = await redraftSeasonPlan(ports, redraft())
    setHours(6)
    const undone = await redraftSeasonPlan(ports, redraft())
    setHours(8)
    setGoalEvents([race('spring', '2027-04-11')])
    const next = await redraftSeasonPlan(ports, redraft())

    expect([synced, undone, next]).toEqual(['unchanged', 'unchanged', ACCEPTED])
    expect(versions.at(-2)?.id).toBe(drafted.id)
    expect(versions.at(-1)?.input.availability.hoursPerWeek).toBe(8)
  })

  it('drafts nothing again when the Athlete accepts a Proposal after it', async () => {
    const { ports, versions, approved } = await declined()
    const kept = versions.find(({ id }) => id === approved.at(-1))
    const saturday = keyedWorkoutsOf(kept!.plan).find(
      ({ workout }) => workout.date > '2027-01-06'
    )!
    const proposal = { id: uuidv7(), reasons: [] }
    await draftProposal(ports, {
      ...proposal,
      changes: [{ before: saturday.key, after: saturday.workout }],
    })

    expect(await approveProposal(ports, proposal.id)).toEqual(ACCEPTED)
    expect(versions.at(-1)?.id).toBe(approved.at(-1))
  })
})
