import { invalidLoginScenarios } from '../../src/data/loginScenarios.js';
import { users } from '../../src/data/users.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { INVENTORY_PATH } from '../../src/pages/InventoryPage.js';

test.use({ authenticatedAs: null });

test.describe('Authentication', () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.goto();
  });

  test('standard user logs in and sees the product inventory', async ({ page, loginPage, inventoryPage }) => {
    await expect(loginPage.passwordInput, 'password input masks what is typed').toHaveAttribute('type', 'password');

    await test.step('log in as standard_user', async () => {
      await loginPage.login(users.standard);
    });

    await expect(page).toHaveURL(INVENTORY_PATH);
    await expect(page).toHaveTitle('Swag Labs');
    await expect(inventoryPage.header.pageTitle).toHaveText('Products');
    await expect(inventoryPage.productCards).toHaveCount(6);
  });

  for (const scenario of invalidLoginScenarios) {
    test(`login is rejected: ${scenario.description}`, async ({ page, loginPage }) => {
      await test.step('submit the credentials', async () => {
        await loginPage.login(scenario.credentials);
      });

      await expect(loginPage.errorMessage).toHaveText(scenario.expectedError);
      await expect(page).not.toHaveURL(INVENTORY_PATH);
    });
  }
});
