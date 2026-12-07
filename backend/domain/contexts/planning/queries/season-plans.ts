import type { AthleteScope } from '@/domain/db/connection'

import type { SeasonPlanVersion } from '../domain/season-plan'
import { postgresAthletesSeasonPlans } from '../adapters/season-plans-postgres'

/** The Version the Athlete approved last, or null before they approved any. */
export const currentSeasonPlanOf = (
  athlete: AthleteScope
): Promise<SeasonPlanVersion | null> =>
  postgresAthletesSeasonPlans(athlete).current()
