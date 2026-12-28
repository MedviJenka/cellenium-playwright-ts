import { test as base, expect } from '@playwright/test';
import { loggerFixtures, type LoggerFixtures } from '../src/logger.js';
import { authStatePath } from '../src/fixtures/auth.fixture.js';
import { authenticatedRoles, users } from '../src/data/users.js';
import { LoginPage } from '../src/pages/LoginPage.js';
import { INVENTORY_PATH } from '../src/pages/InventoryPage.js';

// Not the auth fixture: its storageState override would load the state this file is about to write.
const test = base.extend<LoggerFixtures>(loggerFixtures);

// Runs before the browser projects. The state is saved straight after login, with an empty cart.
for (const role of authenticatedRoles) {
  test(`authenticate as ${role} user`, async ({ page, log }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(users[role]);
    await expect(page).toHaveURL(INVENTORY_PATH);
    await log.step(`save storage state for ${role}`, () => page.context().storageState({ path: authStatePath(role) }));
  });
}
