import type { Locator, Page } from '@playwright/test';
import { z } from 'zod';
import { fetchLocalLocators } from './localLocators.js';

export const STRATEGIES = ['NAME', 'XPATH', 'ID', 'CSS', 'CLASS_NAME', 'LINK_TEXT', 'TAG_NAME', 'TEST_ID'] as const;

export type Strategy = (typeof STRATEGIES)[number];

/** One POM entry: how to find a named element on a screen. */
export const LocatorEntrySchema = z.object({
  strategy: z.preprocess((value) => (typeof value === 'string' ? value.trim().toUpperCase() : value), z.enum(STRATEGIES)),
  value: z.string(),
  actions: z.string().default(''),
  comments: z.string().default(''),
});

export type LocatorEntry = Readonly<z.infer<typeof LocatorEntrySchema>>;

/** A CSS string literal, so values containing quotes or backslashes stay one attribute value. */
export function cssString(value: string): string {
  return `"${value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ')}"`;
}

// Selenium's find_element silently returns the first match; Playwright locators are
// strict-mode by default and throw on multiple matches, so each strategy here resolves
// to the first match (via .first()) to keep that same "resolve to one element" semantics.
export const LOCATOR_MAP: Record<Strategy, (page: Page, value: string) => Locator> = {
  NAME: (page, v) => page.locator(`[name=${cssString(v)}]`).first(),
  XPATH: (page, v) => page.locator(`xpath=${v}`).first(),
  ID: (page, v) => page.locator(`[id=${cssString(v)}]`).first(),
  CSS: (page, v) => page.locator(v).first(),
  CLASS_NAME: (page, v) => page.locator(`.${v}`).first(),
  LINK_TEXT: (page, v) => page.getByText(v, { exact: true }).first(),
  TAG_NAME: (page, v) => page.locator(v).first(),
  TEST_ID: (page, v) => page.getByTestId(v).first(),
};

const cache = new Map<string, Record<string, LocatorEntry>>();

/** Forget every screen read so far, so edited YAML files are read again. */
export function clearLocatorCache(): void {
  cache.clear();
}

/**
 * All locator entries of one screen, read once per process.
 *
 * Every Playwright worker is a separate process, so a parallel run reads each screen
 * file once per worker instead of once per element lookup.
 */
export function fetchLocators(screen: string | undefined, directory?: string): Record<string, LocatorEntry> {
  if (!screen) {
    throw new Error('screen is required to look up locators');
  }
  const key = `${directory ?? ''}\0${screen}`;
  const hit = cache.get(key);
  if (hit) {
    return hit;
  }

  const entries: Record<string, LocatorEntry> = {};
  for (const [name, raw] of Object.entries(fetchLocalLocators(screen, directory))) {
    const result = LocatorEntrySchema.safeParse(raw);
    if (!result.success) {
      const issue = result.error.issues[0];
      const where = issue?.path.length ? ` (${issue.path.join('.')})` : '';
      throw new Error(`Invalid locator '${name}' on screen '${screen}'${where}: ${issue?.message}`);
    }
    entries[name] = Object.freeze(result.data);
  }
  Object.freeze(entries);
  cache.set(key, entries);
  return entries;
}

/** Look up a POM entry of the screen. */
export function getEntry(screen: string | undefined, name: string, directory?: string): LocatorEntry {
  const entries = fetchLocators(screen, directory);
  const entry = entries[name];
  if (!entry) {
    throw new Error(`No locator named '${name}' on screen '${screen}'`);
  }
  return entry;
}

/** Resolve a YAML POM entry to a Playwright Locator. */
export function getLocator(page: Page, screen: string | undefined, name: string, directory?: string): Locator {
  const entry = getEntry(screen, name, directory);
  return LOCATOR_MAP[entry.strategy](page, entry.value);
}
