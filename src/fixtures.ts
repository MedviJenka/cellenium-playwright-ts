import { test as base, expect } from '@playwright/test';
import { PageEngine } from './engine/pageEngine.js';
import { loggerFixtures, type LoggerFixtures } from './logger.js';

export interface CelleniumFixtures {
  engine: PageEngine;
}

/**
 * Playwright Test with an `engine` fixture that wraps the per-test `page`, and a `log` fixture.
 * Every test that logs gets an `execution-log` attachment in the report.
 */
export const test = base.extend<LoggerFixtures>(loggerFixtures).extend<CelleniumFixtures>({
  engine: async ({ page }, use) => {
    await use(new PageEngine(page));
  },
});

export { expect };
