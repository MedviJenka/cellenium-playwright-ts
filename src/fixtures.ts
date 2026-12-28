import { test as base, expect } from '@playwright/test';
import { PageEngine } from './engine/pageEngine.js';
import { loggerFixtures, type LoggerFixtures } from './logger.js';

export interface CelleniumFixtures {
  /** Screen of the YAML POM: `test.use({ screenName: 'Login' })` reads `locators/Login.yaml`. */
  screenName: string | undefined;
  engine: PageEngine;
}

/**
 * Playwright Test with an `engine` fixture that wraps the per-test `page`, and a `log` fixture.
 * Every test that logs gets an `execution-log` attachment in the report.
 */
export const test = base.extend<LoggerFixtures>(loggerFixtures).extend<CelleniumFixtures>({
  screenName: [undefined, { option: true }],
  engine: async ({ page, screenName }, use) => {
    await use(new PageEngine(page, { screen: screenName }));
  },
});

export { expect };
