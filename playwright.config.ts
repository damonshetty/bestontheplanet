import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.AUDIT_BASE_URL || 'http://127.0.0.1:4317'

export default defineConfig({
  testDir: 'e2e',
  timeout: 300_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'off',
  },
  projects: [
    {
      name: 'phone',
      testIgnore: /axe\.spec\.ts/,
      use: { ...devices['Pixel 5'], viewport: { width: 375, height: 812 } },
    },
    {
      name: 'axe-phone',
      testMatch: /axe\.spec\.ts/,
      use: { ...devices['Pixel 5'], viewport: { width: 375, height: 812 } },
    },
    {
      name: 'axe-desktop',
      testMatch: /axe\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
})
