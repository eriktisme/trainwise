// drizzle-kit writes migrations/migrations.js, and Babel inlines the .sql files it imports.
declare module '*/migrations/migrations' {
  const migrations: {
    journal: {
      entries: {
        idx: number
        when: number
        tag: string
        breakpoints: boolean
      }[]
    }
    migrations: Record<string, string>
  }
  export default migrations
}
