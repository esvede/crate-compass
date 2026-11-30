import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const port = 4173;

// The offline page is opened from disk, in every Chromium-based browser that is installed on the machine: the one
// Playwright brings, and Edge when it is there (CI has only the first).
const edgePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const offlineProjects = [
  { name: 'offline-chromium', testMatch: /offline\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
  ...(existsSync(edgePath)
    ? [{ name: 'offline-edge', testMatch: /offline\.spec\.ts/, use: { ...devices['Desktop Edge'], channel: 'msedge' } }]
    : []),
];

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/globalSetup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'off',
  },
  projects: [{ name: 'chromium', testIgnore: /offline\.spec\.ts/, use: { ...devices['Desktop Chrome'] } }, ...offlineProjects],
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
