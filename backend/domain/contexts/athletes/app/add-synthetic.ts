import type { SignInPorts } from './sign-in'

export type AddedSynthetic<Bound> =
  | { readonly outcome: 'added'; readonly bound: Bound }
  | { readonly outcome: 'already synthetic'; readonly bound: Bound }
  | { readonly outcome: 'real athlete' }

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
