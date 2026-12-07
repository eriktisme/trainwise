// drizzle-kit writes migrations/migrations.js, and Babel inlines the .sql files it imports.
declare module '*/migrations/migrations' {
  const migrations: { migrations: Record<string, string> }
  export default migrations
}
