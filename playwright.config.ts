import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run against the Vite dev server of the editor.
 * Browsers are downloaded on first run: `pnpm exec playwright install chromium`
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Optional: point Playwright at a preinstalled Chromium build
        // (e.g. PW_EXECUTABLE_PATH=/path/to/chromium in sandboxed CI where
        // `playwright install` cannot reach the Playwright CDN).
        ...(process.env.PW_EXECUTABLE_PATH
          ? {
              launchOptions: {
                executablePath: process.env.PW_EXECUTABLE_PATH,
                args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
              },
            }
          : {}),
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'pnpm --filter @am-adventure/editor run dev -- --host 127.0.0.1 --port 5173',
        url: 'http://127.0.0.1:5173',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
