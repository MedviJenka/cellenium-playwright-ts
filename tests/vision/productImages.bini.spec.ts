import { catalogProductNames } from '../../src/data/products.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';

// Positive control for bini: on standard_user every photo is correct, so every verdict must match.
// The same check against problem_user lives in regression/problemUser.bini.spec.ts.
test.describe('bini: product photos match their titles (standard_user) @bini', () => {
  for (const productName of catalogProductNames) {
    test(`photo of "${productName}" shows that product`, async ({ inventoryPage, bini }) => {
      await inventoryPage.goto();

      const verdict = await test.step(`bini inspects "${productName}"`, () =>
        bini.inspectProductCard(inventoryPage.productCard(productName), productName));

      expect(verdict.matches_title, `bini: ${verdict.image_depicts} – ${verdict.reason}`).toBe(true);
    });
  }
});
