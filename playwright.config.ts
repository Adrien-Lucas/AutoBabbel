import { defineConfig, devices } from '@playwright/test';

const phone = { ...devices['Pixel 7'] };

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173', trace: 'off', locale: 'fr-FR' },
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: 'e2e', testIgnore: /screenshots\.spec\.ts/, use: phone },
    { name: 'screenshots', testMatch: /screenshots\.spec\.ts/, use: phone },
  ],
});
