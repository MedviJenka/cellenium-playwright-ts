import { catalogProductNames, PLACEHOLDER_IMAGE } from '../../src/data/products.js';
import { users } from '../../src/data/users.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { INVENTORY_PATH } from '../../src/pages/InventoryPage.js';

// Control for BUG-001 and BUG-007: the dog placeholder belongs to problem_user (all cards) and
// visual_user (Backpack) only. Every other account shows a real photo on every card.
const unaffectedUsers = [users.standard, users.performanceGlitch, users.error];

test.use({ authenticatedAs: null });

test.describe('Product images', () => {
  for (const user of unaffectedUsers) {
    test(`${user.username} sees a real photo on every card`, async ({ page, loginPage, inventoryPage }) => {
      await loginPage.goto();
      await loginPage.login(user);
      await expect(page).toHaveURL(INVENTORY_PATH);
      await expect(inventoryPage.productCards).toHaveCount(catalogProductNames.length);

      for (const productName of catalogProductNames) {
        const image = inventoryPage.productCard(productName).image;
        await expect.soft(image, `image of "${productName}"`).toHaveAttribute('src', /\.jpg$/);
        await expect.soft(image, `image of "${productName}"`).not.toHaveAttribute('src', PLACEHOLDER_IMAGE);
      }
    });
  }
});
