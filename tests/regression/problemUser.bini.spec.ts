import {
  catalogProductNames,
  productReferenceImages,
  productCardContext,
  productPhotoExpectation,
  productReferenceExpectation,
} from '../../src/data/products.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { knownDefect } from '../../src/utils/knownDefect.js';

test.use({ authenticatedAs: 'problem' });

// BUG-001 seen by bini: no DOM oracle needed, the model judges the rendered photo against the title.
test.describe('problem_user: bini detects wrong product photos @known-defect @bini', () => {
  for (const productName of catalogProductNames) {
    test(
      `photo of "${productName}" shows that product`,
      knownDefect('BUG-001', 'wrong product images'),
      async ({ inventoryPage, bini }) => {
        await inventoryPage.goto();

        const verdict = await test.step(`bini inspects "${productName}"`, () =>
          bini.check(inventoryPage.productCard(productName).root, productPhotoExpectation(productName), {
            name: productName,
            context: productCardContext,
          }));

        expect(verdict.passed, `bini: ${verdict.observed} – ${verdict.reason}`).toBe(true);
      },
    );
  }
});

// BUG-001 against approved samples: every reference shows the real product,
// problem_user renders a dog on all six cards.
test.describe('problem_user: bini compares product photos with their references @known-defect @bini', () => {
  for (const [productName, referenceImage] of Object.entries(productReferenceImages)) {
    test(
      `photo of "${productName}" matches its reference`,
      knownDefect('BUG-001', 'wrong product images'),
      async ({ inventoryPage, bini }) => {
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
      },
    );
  }
});
