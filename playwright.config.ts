import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.E2E_PORT ?? 3100)
/** Generated placeholder meme library for the meme games. */
const LIBRARY = '.e2e-library'
const baseURL = process.env.BASE_URL ?? `http://localhost:${PORT}`

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  reporter: [['list']],
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Runs against the production build unless BASE_URL points elsewhere.
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `node e2e/fixtures/make-library.mjs ${LIBRARY} 60 && npm run build && MEME_LIBRARY=${LIBRARY} PORT=${PORT} node .output/server/index.mjs`,
        url: baseURL,
        timeout: 240_000,
        reuseExistingServer: false,
      },
})
