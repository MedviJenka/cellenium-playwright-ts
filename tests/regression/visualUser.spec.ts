import type { Locator, Page } from '@playwright/test';
import { checkoutCustomer, productsToPurchase } from '../../src/data/checkoutData.js';
import { catalogProductNames } from '../../src/data/products.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { InventoryPage } from '../../src/pages/InventoryPage.js';
import { knownDefect } from '../../src/utils/knownDefect.js';
import { sortedAscending, sumCents } from '../../src/utils/priceUtils.js';

// Known defects of visual_user (see BUGS.md). Each test asserts the CORRECT behaviour,
// the one standard_user shows, so it fails for as long as the defect exists.
test.use({ authenticatedAs: 'visual' });

/** Layout boxes may differ by sub-pixel rounding between sessions, nothing more. */
const LAYOUT_TOLERANCE_PX = 2;

test.beforeEach(async ({ inventoryPage }) => {
  await inventoryPage.goto();
  await expect(inventoryPage.productCards).toHaveCount(catalogProductNames.length);
});

/** The standard_user inventory in an extra session: the oracle for the correct layout and images. */
async function standardInventory(sessionFor: (role: 'standard') => Promise<Page>): Promise<InventoryPage> {
  const inventory = new InventoryPage(await sessionFor('standard'));
  await inventory.goto();
  await expect(inventory.productCards).toHaveCount(catalogProductNames.length);
  return inventory;
}

/** The rendered box of an element; fails the test when the element is not laid out. */
async function boxOf(locator: Locator, what: string): Promise<{ x: number; y: number; width: number; height: number }> {
  await expect(locator, `${what} is visible`).toBeVisible();
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${what} has no bounding box`);
  return box;
}

type Box = Awaited<ReturnType<typeof boxOf>>;

/** True when `inner` lies completely within `outer`. */
function isInside(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

test.describe('visual_user product cards @known-defect', () => {
  test(
    'every product shows the same image as for standard_user',
    knownDefect('BUG-007', 'backpack shows dog photo'),
    async ({ inventoryPage, sessionFor }) => {
      const standard = await standardInventory(sessionFor);

      for (const productName of catalogProductNames) {
        const standardImage = standard.productCard(productName).image;
        await expect(standardImage).toHaveAttribute('src', /\.jpg$/);
        const expectedSource = String(await standardImage.getAttribute('src'));

        await expect
          .soft(inventoryPage.productCard(productName).image, `image of "${productName}"`)
          .toHaveAttribute('src', expectedSource);
      }
    },
  );

  test(
    'every product keeps its button inside its card',
    knownDefect('BUG-013', 'button outside its card'),
    async ({ inventoryPage }) => {
      for (const productName of catalogProductNames) {
        const card = inventoryPage.productCard(productName);
        const cardBox = await boxOf(card.root, `card of "${productName}"`);
        const buttonBox = await boxOf(card.actionButton, `button of "${productName}"`);

        expect
          .soft(
            isInside(buttonBox, cardBox),
            `button of "${productName}" ${JSON.stringify(buttonBox)} in card ${JSON.stringify(cardBox)}`,
          )
          .toBe(true);
      }
    },
  );

  test(
    'every product name is aligned as for standard_user',
    knownDefect('BUG-014', 'right-aligned product names'),
    async ({ inventoryPage, sessionFor }) => {
      const standard = await standardInventory(sessionFor);

      for (const productName of catalogProductNames) {
        const standardAlign = await standard
          .productCard(productName)
          .name.evaluate((element) => getComputedStyle(element).textAlign);

        await expect
          .soft(inventoryPage.productCard(productName).name, `name of "${productName}"`)
          .toHaveCSS('text-align', standardAlign);
      }
    },
  );
});

test.describe('visual_user prices, sorting and header @known-defect', () => {
  test(
    'every inventory price has two decimals',
    knownDefect('BUG-010', 'price without two decimals'),
    async ({ page }) => {
      const prices = page.getByTestId('inventory-item-price');
      await expect(prices).toHaveCount(catalogProductNames.length);

      for (const price of await prices.all()) {
        await expect.soft(price).toHaveText(/^\$\d+\.\d{2}$/);
      }
    },
  );

  test(
    'sorting by price low to high orders the shown prices',
    knownDefect('BUG-011', 'sort ignores shown prices'),
    async ({ inventoryPage }) => {
      await inventoryPage.sortBy('Price (low to high)');
      await expect(inventoryPage.sortSelect).toHaveValue('lohi');

      const prices = (await inventoryPage.readProducts()).map((product) => product.priceCents);
      expect(prices).toHaveLength(catalogProductNames.length);
      expect(prices).toEqual(sortedAscending(prices));
    },
  );

  test(
    'the cart icon is at the same place as for standard_user',
    knownDefect('BUG-012', 'cart icon moved'),
    async ({ inventoryPage, sessionFor }) => {
      const standard = await standardInventory(sessionFor);
      const expected = await boxOf(standard.header.cartLink, 'standard_user cart icon');
      const actual = await boxOf(inventoryPage.header.cartLink, 'visual_user cart icon');

      expect
        .soft(Math.abs(actual.x - expected.x), `x: ${actual.x} vs ${expected.x}`)
        .toBeLessThanOrEqual(LAYOUT_TOLERANCE_PX);
      expect
        .soft(Math.abs(actual.y - expected.y), `y: ${actual.y} vs ${expected.y}`)
        .toBeLessThanOrEqual(LAYOUT_TOLERANCE_PX);
    },
  );
});

test.describe('visual_user checkout @known-defect', () => {
  test(
    'checkout charges the prices shown on the inventory page',
    knownDefect('BUG-008', 'inventory prices differ from checkout'),
    async ({ page, inventoryPage, cartPage, checkoutInformationPage, checkoutOverviewPage }) => {
      // Prices change on every load, so they are read once, after the clicks and before leaving the page.
      const seenProducts = await test.step('add products and capture the prices the customer saw', async () => {
        await inventoryPage.addToCart(productsToPurchase);
        await expect(inventoryPage.header.cartBadge).toHaveText(String(productsToPurchase.length));
        return Promise.all(productsToPurchase.map((name) => inventoryPage.productCard(name).read()));
      });

      await test.step('go through the cart to the overview', async () => {
        await inventoryPage.header.openCart();
        await expect(cartPage.itemNames).toHaveText(productsToPurchase);
        await cartPage.checkout();
        await checkoutInformationPage.fillCustomer(checkoutCustomer);
        await checkoutInformationPage.continue();
      });

      await expect(page).toHaveURL('/checkout-step-two.html');
      await expect(checkoutOverviewPage.items).toHaveCount(seenProducts.length);

      const overviewProducts = await checkoutOverviewPage.readProducts();
      expect(overviewProducts.map((product) => product.name)).toEqual(productsToPurchase);
      for (const seen of seenProducts) {
        const charged = overviewProducts.find((product) => product.name === seen.name);
        expect.soft(charged?.priceCents, `price of "${seen.name}"`).toBe(seen.priceCents);
      }

      expect(await checkoutOverviewPage.readItemTotalCents()).toBe(
        sumCents(seenProducts.map((product) => product.priceCents)),
      );
    },
  );
});
