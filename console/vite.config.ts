import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Website.Vite in backend/alchemy.run.ts adds Cloudflare's plugin and deploys worker/index.ts in front of the built page.
export default defineConfig({ plugins: [react()] })
