import { defineConfig, devices, type Project } from '@playwright/test';
import { envOrDefault } from './src/data/env.js';
import { getConfig } from './src/settings.js';

const isCI = Boolean(process.env.CI);
const seconds = (name: string, fallback: number): number => Number(envOrDefault(name, String(fallback))) * 1000;

/** Browser projects need the storage state written by the `setup` project. */
const browserProject = (name: string, device: string, overrides: Project = {}): Project => ({
  name,
  dependencies: ['setup'],
  use: { ...devices[device], viewport: { width: 1280, height: 720 } },
  ...overrides,
});

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  // Zero retries locally so failures stay visible; one retry on CI absorbs network blips on the live site.
  retries: isCI ? 1 : 0,
  workers: isCI ? 2 : undefined,
  timeout: seconds('TEST_TIMEOUT_SECONDS', 30),
  expect: {
    timeout: seconds('EXPECT_TIMEOUT_SECONDS', 5),
    // Strict pixel comparison: only anti-aliasing noise is tolerated.
    toHaveScreenshot: { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.001 },
  },
  // `open: 'never'` keeps a failed local run from blocking on the report server; use `npm run report`.
  // On CI each job also writes a blob, named by BLOB_NAME, that the workflow merges into one report.
  reporter: isCI
    ? [
        ['list'],
        ['html', { open: 'never' }],
        ['github'],
        ['blob', { fileName: `report-${envOrDefault('BLOB_NAME', 'local')}.zip` }],
      ]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: envOrDefault('BASE_URL', 'https://www.saucedemo.com'),
    testIdAttribute: 'data-test',
    headless: getConfig().TEST_HEADLESS,
    actionTimeout: seconds('ACTION_TIMEOUT_SECONDS', 10),
    navigationTimeout: seconds('NAVIGATION_TIMEOUT_SECONDS', 15),
    trace: 'retain-on-failure',
    // SCREENSHOT=on keeps a final screenshot of every test, passing ones included.
    screenshot: envOrDefault('SCREENSHOT', 'only-on-failure') === 'on' ? 'on' : 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    // cellenium library unit tests: no browser, no network.
    { name: 'unit', testDir: './tests/unit' },
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'api', testDir: './tests/api' },

    // Functional + security suites on both engines. Known defects, bini and visual have their own projects.
    ...[
      ['chromium', 'Desktop Chrome'],
      ['firefox', 'Desktop Firefox'],
    ].map(([name = '', device = '']) =>
      browserProject(name, device, {
        testIgnore: ['unit/**', 'api/**', 'visual/**', 'vision/**', 'regression/**'],
      }),
    ),
    browserProject('visual-chromium', 'Desktop Chrome', { testDir: './tests/visual' }),
    browserProject('visual-firefox', 'Desktop Firefox', { testDir: './tests/visual' }),
    // Every *.bini.spec.ts, including the known-defect ones under regression/. They call an AI model, so they
    // run in the daily regression workflow or by hand (`npm run test:bini`), not on every pull request.
    browserProject('bini', 'Desktop Chrome', {
      testMatch: /\.bini\.spec\.ts$/,
      timeout: seconds('BINI_TIMEOUT_SECONDS', 120),
    }),
    browserProject('regression', 'Desktop Chrome', {
      testDir: './tests/regression',
      testIgnore: /\.bini\.spec\.ts$/,
      timeout: seconds('BINI_TIMEOUT_SECONDS', 120),
    }),
  ],
});
