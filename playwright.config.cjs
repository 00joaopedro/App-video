const { defineConfig } = require('@playwright/test');
const pilot = process.env.PILOT_DB_CHECK === '1';
module.exports = defineConfig({
  testIgnore: pilot ? [] : ['**/pilot.spec.cjs'],
  testDir: './tests/e2e',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3131',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined }
  },
  webServer: {
    command: 'node dist/apps/api/main.js' + (pilot ? ' --pilot' : ''),
    url: 'http://127.0.0.1:3131/health',
    env: { PORT: '3131' },
    reuseExistingServer: false
  },
  projects: [
    { name: 'celular', use: { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 868 } } }
  ]
});
