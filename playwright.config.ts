import { defineConfig, devices } from '@playwright/test';

// Tests run against the production build served under the same sub-path as GitHub Pages.
const BASE_PATH = `${(process.env.BASE_PATH ?? '/Cat-game').replace(/\/$/, '')}/`;
const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE_PATH}`,
    trace: 'off',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /devices\.spec/ },
    { name: 'devices', testMatch: /devices\.spec/ },
  ],
  webServer: {
    // CI builds once in its own step (E2E_SKIP_BUILD=1) and tests exactly the artifact it deploys.
    command: `${process.env.E2E_SKIP_BUILD ? '' : 'npx vite build && '}npx vite preview --port ${PORT} --strictPort`,
    env: { BASE_PATH },
    url: `http://localhost:${PORT}${BASE_PATH}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
