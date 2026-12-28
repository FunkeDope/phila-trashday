import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

// The tests run on a real build, made for the time in test/e2e/site.mjs.
export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: `http://localhost:${PORT}/phila-trashday/`, trace: 'retain-on-failure', timezoneId: 'America/Los_Angeles' },
  webServer: {
    command: `node test/e2e/serve.mjs ${PORT}`,
    url: `http://localhost:${PORT}/phila-trashday/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } },
  ],
});
