import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests', testMatch: 'e2e.spec.js', workers: 1,
  use: { baseURL: 'http://localhost:5180', viewport: { width: 1280, height: 800 }, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' },
  webServer: { command: 'node tests/serve.mjs', url: 'http://localhost:5180', reuseExistingServer: false },
});
