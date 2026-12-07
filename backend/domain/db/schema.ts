/*
 * Every table, gathered for drizzle-kit, which reads this file to write
 * migrations, so one migration history covers the whole database. Each
 * context declares its own tables, in its own Postgres schema, beside its
 * adapters, which are the only code that touches them.
 */
export * from '../contexts/athletes/adapters/tables'
