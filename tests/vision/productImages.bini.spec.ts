import { catalogProductNames, productCardContext, productPhotoExpectation } from '../../src/data/products.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';

// Positive control for bini: on standard_user every photo is correct, so every answer must pass.
// The same check against problem_user lives in regression/problemUser.bini.spec.ts.
test.describe('bini: product photos match their titles (standard_user) @bini', () => {
  for (const productName of catalogProductNames) {
    test(`photo of "${productName}" shows that product`, async ({ inventoryPage, bini }) => {
      await inventoryPage.goto();

      const { answer } = await test.step(`bini inspects "${productName}"`, () =>
        bini.run(inventoryPage.productCard(productName).root, productPhotoExpectation(productName), {
          name: productName,
          context: productCardContext,
        }));

      expect(answer.verdict, `bini: ${answer.answer}`).toBe('pass');
    });
  }
});
