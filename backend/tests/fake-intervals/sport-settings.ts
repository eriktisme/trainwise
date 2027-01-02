import type { Hono } from 'hono'

/*
 * The athlete and sport-settings endpoints, in the shapes of Intervals.icu's
 * OpenAPI document at https://intervals.icu/api/v1/docs: WithSportSettings
 * and SportSettings, with only the fields TrainWise reads and a few around them.
 */
export interface FakeSportSettings {
  id: number
  types: string[]
  ftp: number | null
  lthr: number | null
  max_hr: number | null
  /** Metres per second. */
  threshold_pace: number | null
  pace_units: string
  power_zones: number[] | null
  power_zone_names: string[] | null
  hr_zones: number[] | null
  hr_zone_names: string[] | null
  pace_zones: number[] | null
  pace_zone_names: string[] | null
  created: string
  updated: string
}

const RUN_THRESHOLD_SECONDS_PER_KM = 278

// Intervals.icu's defaults: seven power zones as a share of FTP, seven heart-rate zones from LTHR, seven pace zones.
export const defaultSportSettings = (): FakeSportSettings[] => [
  {
    id: 1,
    types: ['Ride', 'VirtualRide', 'GravelRide', 'MountainBikeRide'],
    ftp: 248,
    lthr: 163,
    max_hr: 182,
    threshold_pace: null,
    pace_units: 'MINS_KM',
    power_zones: [55, 75, 90, 105, 120, 150, 999],
    power_zone_names: [
      'Active Recovery',
      'Endurance',
      'Tempo',
      'Threshold',
      'VO2 Max',
      'Anaerobic',
      'Neuromuscular',
    ],
    hr_zones: [132, 145, 151, 161, 166, 172, 182],
    hr_zone_names: [
      'Recovery',
      'Aerobic',
      'Tempo',
      'SubThreshold',
      'SuperThreshold',
      'Aerobic Capacity',
      'Anaerobic',
    ],
    pace_zones: null,
    pace_zone_names: null,
    created: '2026-03-01T08:00:00.000+00:00',
    updated: '2026-09-03T18:12:00.000+00:00',
  },
  {
    id: 2,
    types: ['Run', 'VirtualRun', 'TrailRun'],
    ftp: null,
    lthr: 171,
    max_hr: 186,
    threshold_pace: 1000 / RUN_THRESHOLD_SECONDS_PER_KM,
    pace_units: 'MINS_KM',
    power_zones: null,
    power_zone_names: null,
    hr_zones: [138, 152, 159, 169, 174, 181, 186],
    hr_zone_names: [
      'Recovery',
      'Aerobic',
      'Tempo',
      'SubThreshold',
      'SuperThreshold',
      'Aerobic Capacity',
      'Anaerobic',
    ],
    pace_zones: [77.5, 87.7, 94.3, 100, 103.4, 111.5, 999],
    pace_zone_names: [
      'Zone 1',
      'Zone 2',
      'Zone 3',
      'Zone 4',
      'Zone 5a',
      'Zone 5b',
      'Zone 5c',
    ],
    created: '2026-03-01T08:00:00.000+00:00',
    updated: '2026-10-12T07:30:00.000+00:00',
  },
  {
    id: 3,
    types: ['Swim', 'OpenWaterSwim'],
    ftp: null,
    lthr: 150,
    max_hr: 175,
    threshold_pace: 0.95,
    pace_units: 'SECS_100M',
    power_zones: null,
    power_zone_names: null,
    hr_zones: null,
    hr_zone_names: null,
    pace_zones: [80, 90, 100, 999],
    pace_zone_names: null,
    created: '2026-03-01T08:00:00.000+00:00',
    updated: '2026-03-01T08:00:00.000+00:00',
  },
]

export const DEFAULT_RESTING_HEART_RATE = 48

export const addSportSettings = (
  app: Hono,
  name: string,
  athleteOf: (token: string) => string | undefined
) => {
  let sportSettings = defaultSportSettings()

  const tokenOf = (header: string | undefined) =>
    /^Bearer (\S+)$/.exec(header ?? '')?.[1] ?? ''
  const authorised = (header: string | undefined) =>
    athleteOf(tokenOf(header)) !== undefined
  // "0" names the athlete the token belongs to, as on Intervals.icu.
  const isAthlete = (id: string, header: string | undefined) =>
    id === '0' || id === athleteOf(tokenOf(header))

  app.get('/api/v1/athlete/:id', (c) => {
    if (!authorised(c.req.header('Authorization')))
      return c.json({ error: 'unauthorized' }, 401)
    if (!isAthlete(c.req.param('id'), c.req.header('Authorization')))
      return c.json({ error: 'forbidden' }, 403)
    return c.json({
      id: athleteOf(tokenOf(c.req.header('Authorization'))),
      name,
      icu_resting_hr: DEFAULT_RESTING_HEART_RATE,
      sportSettings,
    })
  })

  // The athlete changing a sport's settings on Intervals.icu, as its own app does.
  app.put('/api/v1/athlete/:athleteId/sport-settings/:id', async (c) => {
    if (!authorised(c.req.header('Authorization')))
      return c.json({ error: 'unauthorized' }, 401)
    if (!isAthlete(c.req.param('athleteId'), c.req.header('Authorization')))
      return c.json({ error: 'forbidden' }, 403)
    const id = c.req.param('id')
    const found = sportSettings.find(
      (each) => String(each.id) === id || each.types.includes(id)
    )
    if (found === undefined) return c.json({ error: 'not found' }, 404)
    const changes = await c.req.json<Partial<FakeSportSettings>>()
    const changed = {
      ...found,
      // Unlike Intervals.icu's, a test may date the change, to put back a value set long ago.
      updated: new Date().toISOString(),
      ...changes,
      id: found.id,
    }
    sportSettings = sportSettings.map((each) =>
      each.id === found.id ? changed : each
    )
    return c.json(changed)
  })
}
