import type { NextConfig } from 'next'

export default {
  // A test's dev server builds into its own folder, beside a developer's.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  devIndicators: false,
  poweredByHeader: false,
  reactStrictMode: true,
} satisfies NextConfig
