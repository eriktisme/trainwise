import { defineConfig } from 'drizzle-kit'

// Writes SQL from the schema; it needs no database, so it holds no credentials.
export default defineConfig({
  schema: './domain/db/schema.ts',
  out: './domain/db/migrations',
  dialect: 'postgresql',
})
