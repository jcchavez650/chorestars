import { defineConfig } from '@playwright/test'
import fs from 'node:fs'

// Use the machine's preinstalled Chromium when present (CI installs its own).
const localChromium = '/opt/pw-browsers/chromium'

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:4173/chorestars/',
    launchOptions: fs.existsSync(localChromium) ? { executablePath: localChromium, args: ['--no-sandbox'] } : {},
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npm run build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173/chorestars/', reuseExistingServer: true, timeout: 120_000 },
})
