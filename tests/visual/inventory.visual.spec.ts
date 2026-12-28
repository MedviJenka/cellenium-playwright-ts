import { expect, test } from '../../src/fixtures/test.fixture.js';

// Baselines are per browser and per OS: inventory-page-<project>-<platform>.png.
// Update them with `npm run test:visual:update` (see README).
test.describe('Visual regression @visual', () => {
  test('inventory page matches the baseline', async ({ page, inventoryPage }) => {
    await inventoryPage.goto();
    await expect(inventoryPage.productCards).toHaveCount(6);
    // Product photos load lazily; wait until every image has decoded before the first comparison frame.
    await expect
      .poll(() =>
        page.evaluate(() => Array.from(document.images).every((image) => image.complete && image.naturalWidth > 0)),
      )
      .toBe(true);

    await expect(page).toHaveScreenshot('inventory-page.png', { fullPage: true });
  });
});
