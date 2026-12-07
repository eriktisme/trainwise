import { defineConfig } from 'drizzle-kit'

// The `expo` driver also writes migrations.js, which bundles the SQL into the app.
export default defineConfig({
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'sqlite',
  driver: 'expo',
})
