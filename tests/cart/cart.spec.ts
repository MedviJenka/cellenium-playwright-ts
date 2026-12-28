import { cartScenario } from '../../src/data/products.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';

const { productToRemove, productToKeep } = cartScenario;

test.describe('Shopping cart', () => {
  test('removing one of two products leaves the other in the cart', async ({ page, inventoryPage, cartPage }) => {
    await inventoryPage.goto();

    await test.step('add two different products', async () => {
      await inventoryPage.addToCart([productToRemove, productToKeep]);
    });

    await expect(inventoryPage.header.cartBadge).toHaveText('2');

    await test.step('open the cart', async () => {
      await inventoryPage.header.openCart();
    });

    await expect(page).toHaveURL('/cart.html');
    await expect(cartPage.itemNames).toHaveText([productToRemove, productToKeep]);

    await test.step(`remove "${productToRemove}"`, async () => {
      await cartPage.removeProduct(productToRemove);
    });

    await expect(cartPage.header.cartBadge).toHaveText('1');
    await expect(cartPage.itemNames).toHaveText([productToKeep]);
  });
});
