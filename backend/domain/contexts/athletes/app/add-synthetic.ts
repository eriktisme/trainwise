import type { SignInPorts } from './sign-in'

export type AddedSynthetic<Bound> =
  | { readonly outcome: 'added'; readonly bound: Bound }
  | { readonly outcome: 'already synthetic'; readonly bound: Bound }
  | { readonly outcome: 'real athlete' }

/*
 * Makes the User's Athlete a Synthetic Athlete, flagged from the moment it
 * is made. A User whose Athlete already exists as a real one is refused, so
 * a person's own training can never be flagged, or mixed with made-up data.
 */
export const addSynthetic = async <Bound>(
  ports: SignInPorts<Bound>
): Promise<AddedSynthetic<Bound>> => {
  const { outcome, athlete } = await ports.usersAthlete.findOrAdd({
    id: ports.newAthleteId(),
    synthetic: true,
    createdAt: ports.now(),
  })
  if (!athlete.synthetic) return { outcome: 'real athlete' }
  const { bound, profiles } = ports.bindTo(athlete)
  if (outcome === 'found') return { outcome: 'already synthetic', bound }
  await profiles.addEmpty()
  return { outcome: 'added', bound }
}
