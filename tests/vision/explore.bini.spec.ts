import { expect, test } from '../../src/fixtures/test.fixture.js';

// Multi-step bini: the model drives the page itself, then the DOM confirms what it claims.
test.describe('bini: explores the app toward a goal (standard_user) @bini', () => {
  test('adds the backpack to the cart and sees it there', async ({ page, inventoryPage, cartPage, bini }) => {
    await inventoryPage.goto();

    const verdict = await test.step('bini explores', () =>
      bini.explore(
        page,
        'Add "Sauce Labs Backpack" to the cart, open the cart and confirm the backpack is listed in it.',
        { context: 'SauceDemo, an online clothing and accessories shop.' },
      ));

    expect(verdict.goal_met, `bini: ${verdict.reason}\n${verdict.observations.join('\n')}`).toBe(true);
    // The verdict is the model's claim; the DOM is the oracle.
    await cartPage.goto();
    await expect(cartPage.cartItems.filter({ hasText: 'Sauce Labs Backpack' })).toHaveCount(1);
  });
});
