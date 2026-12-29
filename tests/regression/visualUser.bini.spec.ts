import {
  catalogProductNames,
  productReferenceImages,
  productCardContext,
  productPhotoExpectation,
  productReferenceExpectation,
} from '../../src/data/products.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { knownDefect } from '../../src/utils/knownDefect.js';

test.use({ authenticatedAs: 'visual' });

// BUG-007 seen by bini: no DOM oracle needed, the model judges the rendered photo against the title.
test.describe('visual_user: bini detects wrong product photos @known-defect @bini', () => {
  for (const productName of catalogProductNames) {
    test(
      `photo of "${productName}" shows that product`,
      knownDefect('BUG-007', 'backpack shows dog photo'),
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

// BUG-007 against approved samples: only the Backpack card differs (dog photo); the other five match.
test.describe('visual_user: bini compares product photos with their references @known-defect @bini', () => {
  for (const [productName, referenceImage] of Object.entries(productReferenceImages)) {
    test(
      `photo of "${productName}" matches its reference`,
      knownDefect('BUG-007', 'backpack shows dog photo'),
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
