import { protectedRoutes, routeGuardError, SESSION_COOKIE } from '../../src/data/security.js';
import { users } from '../../src/data/users.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { INVENTORY_PATH } from '../../src/pages/InventoryPage.js';

test.describe('Security: access control @security', () => {
  test.describe('unauthenticated visitor', () => {
    test.use({ authenticatedAs: null });

    for (const route of protectedRoutes) {
      test(`is redirected to login when opening ${route}`, async ({ page, loginPage }) => {
        await page.goto(route);

        await expect(page).toHaveURL('/');
        await expect(loginPage.errorMessage).toHaveText(routeGuardError(route));
      });
    }

    test('forged session cookie for a locked-out user is still refused', async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: SESSION_COOKIE, value: users.lockedOut.username, url: baseURL }]);

      await page.goto(INVENTORY_PATH);

      await expect(page).toHaveURL('/');
    });
  });

  test.describe('logged-in user', () => {
    test('logout ends the session for direct navigation and the back button', async ({
      page,
      context,
      inventoryPage,
      loginPage,
    }) => {
      await inventoryPage.goto();
      await expect(inventoryPage.productCards.first()).toBeVisible();

      await test.step('log out', async () => {
        await inventoryPage.header.logout();
      });

      await expect(page).toHaveURL('/');
      expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain(SESSION_COOKIE);

      await test.step('press back', async () => {
        await page.goBack();
      });

      await expect(page).toHaveURL('/');
      await expect(loginPage.errorMessage).toHaveText(routeGuardError(INVENTORY_PATH));

      await test.step('open the inventory directly', async () => {
        await page.goto(INVENTORY_PATH);
      });

      await expect(page).toHaveURL('/');
    });
  });
});
