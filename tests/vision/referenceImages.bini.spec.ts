import { productReferenceImages, productReferenceExpectation } from '../../src/data/products.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';

// Positive control: on standard_user every photo matches its approved reference.
// The same comparison against problem_user lives in regression/problemUser.bini.spec.ts.
test.describe('bini: product photos match their reference images (standard_user) @bini', () => {
  for (const [productName, referenceImage] of Object.entries(productReferenceImages)) {
    test(`photo of "${productName}" matches its reference`, async ({ inventoryPage, bini }) => {
      await inventoryPage.goto();

      const verdict = await test.step(`bini compares "${productName}" with its reference`, () =>
        bini.compare(
          inventoryPage.productCard(productName).image,
          referenceImage,
          productReferenceExpectation(productName),
          {
            name: productName,
          },
        ));

      expect(verdict.matches, `bini: ${verdict.actual_depicts} – ${verdict.reason}`).toBe(true);
    });
  }
});
