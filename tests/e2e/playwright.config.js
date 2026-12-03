import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

function resolveBrowserUseOptions() {
  if (process.env.E2E_BROWSER_CHANNEL) {
    return { channel: process.env.E2E_BROWSER_CHANNEL };
  }
  const localAppData = process.env.LOCALAPPDATA || '';
  const cachedChrome = path.join(localAppData, 'ms-playwright', 'chromium-1255', 'chrome-win64', 'chrome.exe');
  const cachedHeadless = path.join(localAppData, 'ms-playwright', 'chromium_headless_shell-1255', 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
  if (fs.existsSync(cachedChrome) || fs.existsSync(cachedHeadless)) {
    return {};
  }
  // Fallback to Edge only if cached Chromium-1255 is unavailable
  return { channel: 'msedge' };
}

export default defineConfig({
  testDir: './tests',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  globalSetup: './helpers/globalSetup.mjs',
  globalTeardown: './helpers/globalTeardown.mjs',
  outputDir: './test-results',
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  use: {
    ...devices['Desktop Chrome'],
    ...resolveBrowserUseOptions(),
    baseURL: process.env.E2E_FRONTEND_URL || 'http://127.0.0.1:15173',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
});
