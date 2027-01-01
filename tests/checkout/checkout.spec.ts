import {
  checkoutCustomer,
  ORDER_CONFIRMATION,
  productsToPurchase,
  TAX_RATE_PERCENT,
} from '../../src/data/checkoutData.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { sumCents } from '../../src/utils/priceUtils.js';

test.describe('Checkout', () => {
  test('customer buys three products and the totals match their prices', async ({
    page,
    inventoryPage,
    cartPage,
    checkoutInformationPage,
    checkoutOverviewPage,
    checkoutCompletePage,
  }) => {
    await inventoryPage.goto();

    const selectedProducts = await test.step('add products and capture their names and prices', async () => {
      await inventoryPage.addToCart(productsToPurchase);
      return Promise.all(productsToPurchase.map((name) => inventoryPage.productCard(name).read()));
    });

    expect(selectedProducts.map((product) => product.name)).toEqual(productsToPurchase);

    await test.step('go to the cart', async () => {
      await inventoryPage.header.openCart();
      await expect(cartPage.itemNames).toHaveText(productsToPurchase);
    });

    await test.step('continue shopping keeps the cart', async () => {
      await cartPage.continueShopping();
      await expect(page).toHaveURL('/inventory.html');
      await inventoryPage.header.openCart();
      await expect(cartPage.cartItems).toHaveCount(selectedProducts.length);
      await cartPage.checkout();
    });

    await test.step('enter customer information', async () => {
      await checkoutInformationPage.fillCustomer(checkoutCustomer);
      await checkoutInformationPage.continue();
    });

    await expect(page).toHaveURL('/checkout-step-two.html');

    await expect(checkoutOverviewPage.items).toHaveCount(selectedProducts.length);
    expect(await checkoutOverviewPage.readProducts()).toEqual(selectedProducts);

    const expectedItemTotalCents = sumCents(selectedProducts.map((product) => product.priceCents));
    expect(await checkoutOverviewPage.readItemTotalCents()).toBe(expectedItemTotalCents);

    const taxCents = await checkoutOverviewPage.readTaxCents();
    expect(taxCents).toBe(Math.round((expectedItemTotalCents * TAX_RATE_PERCENT) / 100));
    expect(await checkoutOverviewPage.readTotalCents()).toBe(expectedItemTotalCents + taxCents);

    await test.step('complete the purchase', async () => {
      await checkoutOverviewPage.finish();
    });

    await expect(page).toHaveURL('/checkout-complete.html');
    await expect(checkoutCompletePage.confirmationHeader).toHaveText(ORDER_CONFIRMATION);
    await expect(checkoutCompletePage.header.cartBadge).toBeHidden();
  });
});
