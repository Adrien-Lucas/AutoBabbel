import { defineConfig, devices } from '@playwright/test';

const phone = { ...devices['Pixel 7'] };

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    locale: 'fr-FR',
    // Tests start on the home screen: the first-launch questions have their own test, which removes this mark.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'autobabbel:skip-onboarding', value: '1' }] }] },
  },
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
