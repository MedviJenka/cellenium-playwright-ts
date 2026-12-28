import { catalogProductNames } from '../../src/data/products.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { sortedAscending } from '../../src/utils/priceUtils.js';

test.describe('Product sorting', () => {
  test('sorting by price low to high orders products by ascending price', async ({ inventoryPage }) => {
    await inventoryPage.goto();

    await test.step('sort by Price (low to high)', async () => {
      await inventoryPage.sortBy('Price (low to high)');
    });

    await expect(inventoryPage.sortSelect).toHaveValue('lohi');

    // A non-empty, complete list is required: an empty list would trivially be "sorted".
    await expect(inventoryPage.productCards).toHaveCount(catalogProductNames.length);

    const displayedPrices = await test.step('read the displayed prices', async () => {
      const products = await inventoryPage.readProducts();
      return products.map((product) => product.priceCents);
    });

    expect(displayedPrices).toHaveLength(catalogProductNames.length);
    expect(displayedPrices).toEqual(sortedAscending(displayedPrices));
  });
});
