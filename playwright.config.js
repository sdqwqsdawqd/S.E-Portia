import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173/S.E-Portia/',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx vite --mode test --port 4173 --strictPort',
    url: 'http://localhost:4173/S.E-Portia/',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
