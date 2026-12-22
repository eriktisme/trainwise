import { unitConfig } from '@repo/config/vitest/unit'
import { mergeConfig } from 'vitest/config'

// The Worker's specs live beside it in worker/, outside src/.
export default mergeConfig(unitConfig, {
  test: { include: ['worker/**/*.spec.ts'] },
})
