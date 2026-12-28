import path from 'node:path';
import { test as base, type Page } from '@playwright/test';
import type { AuthenticatedRole } from '../data/users.js';
import { loggerFixtures, type LoggerFixtures } from '../logger.js';

const AUTH_DIR = path.resolve('.auth');

/** Where `auth.setup.ts` saves a role's storage state. The directory is git-ignored. */
export function authStatePath(role: AuthenticatedRole): string {
  return path.join(AUTH_DIR, `${role}.json`);
}

export interface AuthFixtures {
  /**
   * Who the test's `page` is logged in as. `null` starts unauthenticated (login and security tests).
   * Set it with `test.use({ authenticatedAs: 'problem' })`.
   */
  authenticatedAs: AuthenticatedRole | null;
  /** Opens a page in an extra, isolated context logged in as `role`; closed automatically after the test. */
  sessionFor: (role: AuthenticatedRole) => Promise<Page>;
}

/** Logging fixtures come first so every test attaches its execution log to the report. */
export const test = base.extend<LoggerFixtures>(loggerFixtures).extend<AuthFixtures>({
  authenticatedAs: ['standard', { option: true }],

  // Every test gets a fresh context built from a saved state, so cart contents never leak between tests.
  storageState: async ({ authenticatedAs }, use) => {
    await use(authenticatedAs ? authStatePath(authenticatedAs) : { cookies: [], origins: [] });
  },

  sessionFor: async ({ browser, baseURL, viewport }, use) => {
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await use(async (role) => {
      const context = await browser.newContext({ baseURL, viewport, storageState: authStatePath(role) });
      contexts.push(context);
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});
