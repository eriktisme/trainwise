import { defineConfig } from 'vitest/config'

export const unitConfig = defineConfig({
  test: {
    include: ['src/**/*.spec.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/*.integration.spec.ts'],
  },
})

export default unitConfig
