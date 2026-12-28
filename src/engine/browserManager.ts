/**
 * Launch a Playwright browser, context, and page for scripts outside Playwright Test.
 *
 * Playwright ships and manages its own browser binaries (one-time setup:
 * `npx playwright install chromium`), so there is no driver download step here.
 */

import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContext,
  type HTTPCredentials,
  type Page,
} from '@playwright/test';
import { getConfig } from '../settings.js';
import { PageEngine, type PageEngineOptions } from './pageEngine.js';

const LAUNCHERS = { chromium, firefox, webkit };

export interface BrowserManagerOptions extends PageEngineOptions {
  /** Defaults to the TEST_HEADLESS setting. */
  headless?: boolean;
  browserName?: keyof typeof LAUNCHERS;
  /** HTTP basic auth: Playwright only accepts it when the context is created. */
  httpCredentials?: HTTPCredentials;
}

export class BrowserManager {
  private constructor(
    readonly browser: Browser,
    readonly context: BrowserContext,
    readonly engine: PageEngine,
  ) {}

  /** The engine's current page; it follows `engine.switchToNewTab()` and `engine.switchToMainTab()`. */
  get page(): Page {
    return this.engine.page;
  }

  static async launch(options: BrowserManagerOptions = {}): Promise<BrowserManager> {
    const {
      headless = getConfig().TEST_HEADLESS,
      browserName = 'chromium',
      httpCredentials,
      ...engineOptions
    } = options;
    const browser = await LAUNCHERS[browserName].launch({ headless });
    try {
      const context = await browser.newContext({ httpCredentials });
      const page = await context.newPage();
      return new BrowserManager(browser, context, new PageEngine(page, engineOptions));
    } catch (error) {
      await browser.close(); // do not leak a browser process when setup fails
      throw error;
    }
  }

  async teardown(): Promise<void> {
    try {
      await this.context.close();
    } finally {
      await this.browser.close();
    }
  }
}
