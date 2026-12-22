import { unitConfig } from '@repo/config/vitest/unit'
import { mergeConfig } from 'vitest/config'

// The Worker's specs live beside it in worker/, outside src/, and the pages' in src/.
export default mergeConfig(unitConfig, {
  test: { include: ['worker/**/*.spec.ts', 'src/**/*.spec.ts'] },
})
