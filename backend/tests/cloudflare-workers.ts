// Unit tests run in Node, which has no workerd module; an entrypoint class only needs to exist there.
export class WorkerEntrypoint<Env = unknown> {
  constructor(
    protected readonly ctx: unknown,
    protected readonly env: Env
  ) {}
}

export class WorkflowEntrypoint<Env = unknown> extends WorkerEntrypoint<Env> {}

export class DurableObject<Env = unknown> extends WorkerEntrypoint<Env> {}
