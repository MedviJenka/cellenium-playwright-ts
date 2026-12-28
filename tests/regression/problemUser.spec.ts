import { checkoutCustomer } from '../../src/data/checkoutData.js';
import { catalogProductNames } from '../../src/data/products.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { knownDefect } from '../../src/utils/knownDefect.js';
import { InventoryPage } from '../../src/pages/InventoryPage.js';
import { sortedAscending } from '../../src/utils/priceUtils.js';

// Known defects of problem_user (see BUGS.md). Each test asserts the CORRECT behaviour,
// the one standard_user shows, so it fails for as long as the defect exists.
test.use({ authenticatedAs: 'problem' });

test.beforeEach(async ({ inventoryPage }) => {
  await inventoryPage.goto();
  await expect(inventoryPage.productCards).toHaveCount(catalogProductNames.length);
});

test.describe('problem_user product cards @known-defect', () => {
  test(
    'every product shows the same image as for standard_user',
    knownDefect('BUG-001', 'wrong product images'),
    async ({ inventoryPage, sessionFor }) => {
      const standardInventory = new InventoryPage(await sessionFor('standard'));
      await standardInventory.goto();

      for (const productName of catalogProductNames) {
        const standardImage = standardInventory.productCard(productName).image;
        await expect(standardImage).toHaveAttribute('src', /\.jpg$/);
        const expectedSource = String(await standardImage.getAttribute('src'));

        await expect
          .soft(inventoryPage.productCard(productName).image, `image of "${productName}"`)
          .toHaveAttribute('src', expectedSource);
      }
    },
  );

  // One test per product: every add must start from an empty cart, so the badge shows 1.
  for (const productName of catalogProductNames) {
    test(
      `"${productName}" can be added to the cart`,
      knownDefect('BUG-002', 'add to cart ignored'),
      async ({ inventoryPage }) => {
        await inventoryPage.productCard(productName).addToCart();

        await expect(inventoryPage.productCard(productName).removeButton).toBeVisible();
        await expect(inventoryPage.header.cartBadge).toHaveText('1');
      },
    );
  }

  test(
    'every product title opens its own details page',
    knownDefect('BUG-006', 'wrong details page'),
    async ({ page, inventoryPage }) => {
      for (const productName of catalogProductNames) {
        await test.step(`open the details of "${productName}"`, async () => {
          await inventoryPage.goto();
          await inventoryPage.productCard(productName).openDetails();

          await expect(page).toHaveURL(/inventory-item\.html\?id=\d+/);
          await expect
            .soft(page.getByTestId('inventory-item-name'), `details page of "${productName}"`)
            .toHaveText(productName);
        });
      }
    },
  );
});

test.describe('problem_user cart, sorting and checkout @known-defect', () => {
  test(
    'removing a product on the inventory page empties the cart',
    knownDefect('BUG-003', 'remove ignored'),
    async ({ inventoryPage }) => {
      const card = inventoryPage.productCard('Sauce Labs Backpack');
      await card.addToCart();
      await expect(inventoryPage.header.cartBadge).toHaveText('1');

      await card.remove();

      await expect(inventoryPage.header.cartBadge).toBeHidden();
      await expect(card.addToCartButton).toBeVisible();
    },
  );

  test(
    'sorting by price low to high orders the products',
    knownDefect('BUG-004', 'sorting ignored'),
    async ({ inventoryPage }) => {
      await inventoryPage.sortBy('Price (low to high)');

      const prices = (await inventoryPage.readProducts()).map((product) => product.priceCents);
      expect(prices).toHaveLength(catalogProductNames.length);
      expect(prices).toEqual(sortedAscending(prices));
    },
  );

  test(
    'checkout information fields keep their values',
    knownDefect('BUG-005', 'last name typed into first name'),
    async ({ inventoryPage, cartPage, checkoutInformationPage }) => {
      await inventoryPage.productCard('Sauce Labs Backpack').addToCart();
      await inventoryPage.header.openCart();
      await cartPage.checkout();

      await checkoutInformationPage.fillCustomer(checkoutCustomer);

      await expect(checkoutInformationPage.firstNameInput).toHaveValue(checkoutCustomer.firstName);
      await expect(checkoutInformationPage.lastNameInput).toHaveValue(checkoutCustomer.lastName);
      await expect(checkoutInformationPage.postalCodeInput).toHaveValue(checkoutCustomer.postalCode);
    },
  );
});
