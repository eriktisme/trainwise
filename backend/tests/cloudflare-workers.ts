// Unit tests run in Node, which has no workerd module; an entrypoint class only needs to exist there.
export class WorkerEntrypoint<Env = unknown> {
  constructor(
    protected readonly ctx: unknown,
    protected readonly env: Env
  ) {}
}
