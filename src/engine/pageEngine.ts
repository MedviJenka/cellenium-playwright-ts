import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { Logger } from '../logger.js';
import { getConfig } from '../settings.js';

const log = new Logger('page-engine');

/** An XPath string literal for any value; XPath 1.0 has no escapes, so mixed quotes need concat(). */
export function xpathLiteral(value: string): string {
  if (!value.includes("'")) return `'${value}'`;
  if (!value.includes('"')) return `"${value}"`;
  return `concat(${value
    .split("'")
    .map((part) => `'${part}'`)
    .join(`, "'", `)})`;
}

/** An element: a Playwright Locator, or a selector string for `page.locator()`. */
export type Target = Locator | string;

export interface PageEngineOptions {
  /** Defaults to the SCREENSHOTS_DIR setting. */
  screenshotsDir?: string;
}

/**
 * Logged page helpers over a Playwright page.
 *
 * The engine does not own the browser: in tests the `engine` fixture wraps the
 * per-test `page` of Playwright Test, in scripts use `BrowserManager`.
 */
export class PageEngine {
  private readonly screenshotsDir?: string;

  constructor(
    public page: Page,
    options: PageEngineOptions = {},
  ) {
    this.screenshotsDir = options.screenshotsDir;
  }

  get context(): BrowserContext {
    return this.page.context();
  }

  /** The Locator of a target, without waiting: a selector string resolves on the current page. */
  locator(target: Target): Locator {
    return typeof target === 'string' ? this.page.locator(target) : target;
  }

  async getWeb(url: string): Promise<void> {
    // Relative URLs resolve against `use.baseURL` in playwright.config.ts.
    await log.step(`open ${url}`, () => this.page.goto(url));
  }

  async getElement(target: Target, timeout = 10_000): Promise<Locator> {
    const locator = this.locator(target);
    // A Locator is a lazy query, so wait to fail fast with a clear timeout.
    await locator.waitFor({ state: 'attached', timeout });
    log.debug(`element found: ${locator}`);
    return locator;
  }

  getDynamicElement(attribute: string, value: string): Locator {
    // explanation ............ //*[contains(@<attribute>, <value>)]
    // example ................ //*[contains(@name, "btnK")]
    return this.page.locator(`xpath=//*[contains(@${attribute}, ${xpathLiteral(value)})]`);
  }

  async waitForElement(target: Target, timeout = 5_000): Promise<Locator> {
    const locator = this.locator(target);
    await log.step(`wait for ${locator} to be visible`, () => locator.waitFor({ state: 'visible', timeout }), {
      data: { timeout },
    });
    return locator;
  }

  async getScreenshot(name?: string): Promise<string> {
    const directory = this.screenshotsDir ?? getConfig().SCREENSHOTS_DIR;
    fs.mkdirSync(directory, { recursive: true });
    const file = path.join(directory, `${name ?? randomUUID()}.png`);
    await this.page.screenshot({ path: file });
    log.info(`screenshot saved: ${file}`);
    return file;
  }

  async dropdown(target: Target, label: string): Promise<void> {
    const locator = this.locator(target);
    await log.step(`select "${label}" in ${locator}`, async () => (await this.getElement(locator)).selectOption({ label }));
  }

  async countElements(target: Target, tag: string): Promise<number> {
    const locator = await this.getElement(target);
    const count = await locator.locator(tag).count();
    log.info(`${count} ${tag} elements in ${locator}`);
    return count;
  }

  async countRows(target: Target, structure: string): Promise<number> {
    return (await this.getElement(target)).locator(structure).count();
  }

  async pressKeyboardKey(key: string, modifier: string | null = 'Control'): Promise<void> {
    const combo = modifier ? `${modifier}+${key}` : key;
    await log.step(`press ${combo}`, () => this.page.keyboard.press(combo));
  }

  async scrollPage(direction: 'up' | 'down', px: number): Promise<void> {
    await this.page.mouse.wheel(0, direction === 'up' ? -px : px);
  }

  /** Open a new tab (optionally at url) and make it the engine's page. */
  async switchToNewTab(url?: string): Promise<Page> {
    this.page = await this.context.newPage();
    if (url) {
      await this.page.goto(url);
    }
    log.info(`switched to a new tab${url ? `: ${url}` : ''}`);
    return this.page;
  }

  async switchToMainTab(): Promise<Page> {
    const [main] = this.context.pages();
    if (!main) {
      throw new Error('the browser context has no open pages');
    }
    this.page = main;
    await this.page.bringToFront();
    log.info('switched to the main tab');
    return this.page;
  }
}
