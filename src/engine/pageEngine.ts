import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { Logger } from '../logger.js';
import { getEntry, getLocator } from '../locators/locators.js';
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

export interface PageEngineOptions {
  /** Screen whose `<screen>.yaml` resolves element names. Switch it after a navigation. */
  screen?: string;
  /** Defaults to the LOCATORS_DIR setting. */
  locatorsDir?: string;
  /** Defaults to the SCREENSHOTS_DIR setting. */
  screenshotsDir?: string;
}

/**
 * Page helpers that resolve element names through the POM of the current screen.
 *
 * The engine does not own the browser: in tests the `engine` fixture wraps the
 * per-test `page` of Playwright Test, in scripts use `BrowserManager`.
 * Switch screens after a navigation with `engine.screen = 'Dashboard'`.
 */
export class PageEngine {
  screen?: string;
  private readonly locatorsDir?: string;
  private readonly screenshotsDir?: string;

  constructor(
    public page: Page,
    options: PageEngineOptions = {},
  ) {
    this.screen = options.screen;
    this.locatorsDir = options.locatorsDir;
    this.screenshotsDir = options.screenshotsDir;
  }

  get context(): BrowserContext {
    return this.page.context();
  }

  /** The Locator of a named element on the current screen, without waiting. */
  locator(name: string): Locator {
    return getLocator(this.page, this.screen, name, this.locatorsDir);
  }

  async getWeb(url: string): Promise<void> {
    // Relative URLs resolve against `use.baseURL` in playwright.config.ts.
    await log.step(`open ${url}`, () => this.page.goto(url), { data: { screen: this.screen } });
  }

  async getElement(name: string, timeout = 10_000): Promise<Locator> {
    const locator = this.locator(name);
    // A Locator is a lazy query, so wait to fail fast with a clear timeout.
    await locator.waitFor({ state: 'attached', timeout });
    log.debug(`element found: ${name}`, { screen: this.screen });
    return locator;
  }

  getDynamicElement(attribute: string, name: string): Locator {
    // explanation ............ //*[contains(@<attribute>, <value of name>)]
    // example ................ //*[contains(@name, "btnK")]
    const entry = getEntry(this.screen, name, this.locatorsDir);
    return this.page.locator(`xpath=//*[contains(@${attribute}, ${xpathLiteral(entry.value)})]`);
  }

  async waitForElement(name: string, timeout = 5_000): Promise<Locator> {
    const locator = this.locator(name);
    await log.step(`wait for "${name}" to be visible`, () => locator.waitFor({ state: 'visible', timeout }), {
      data: { screen: this.screen, timeout },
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

  async dropdown(name: string, label: string): Promise<void> {
    await log.step(`select "${label}" in ${name}`, async () => (await this.getElement(name)).selectOption({ label }));
  }

  async countElements(name: string, tag: string): Promise<number> {
    const count = await (await this.getElement(name)).locator(tag).count();
    log.info(`${count} ${tag} elements in ${name}`);
    return count;
  }

  async countRows(name: string, structure: string): Promise<number> {
    return (await this.getElement(name)).locator(structure).count();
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
