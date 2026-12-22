// A new test address for a flow that signs up a User of its own, as output.email: KIND names the flow, and RUN_TAG the run.
// `pnpm --filter mobile e2e` passes RUN_TAG and, once Maestro exits, deletes the Users whose address holds it, so another checkout's run keeps its own.
// A bare `maestro test` passes none, and its Users wait for `pnpm --filter mobile e2e:clean-users`.
const run = typeof RUN_TAG === 'undefined' || !RUN_TAG ? '' : `${RUN_TAG}-`
output.email = `maestro-${KIND}-${run}${Date.now()}+clerk_test@trainwise.dev`
