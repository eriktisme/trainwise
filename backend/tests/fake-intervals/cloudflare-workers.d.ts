// Only a Worker's own type-check knows workerd's modules, and this one is checked with the tests.
declare module 'cloudflare:workers' {
  export { WorkerEntrypoint } from '@/tests/cloudflare-workers'
}
