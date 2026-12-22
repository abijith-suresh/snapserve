import { defineConfig, devices } from '@playwright/test'

/**
 * One journey against a stack that is already running (the Compose stack, demo data on); see
 * CONTRIBUTING § End-to-end test. Nothing here starts or stops the app.
 */
export default defineConfig({
  testDir: './e2e',
  // Not *.spec.ts or *.test.ts, which Vitest would pick up.
  testMatch: '**/*.e2e.ts',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
})
