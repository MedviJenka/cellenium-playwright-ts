/** The six products of the SauceDemo catalog, in the default (A to Z) order. */
export const catalogProductNames = [
  'Sauce Labs Backpack',
  'Sauce Labs Bike Light',
  'Sauce Labs Bolt T-Shirt',
  'Sauce Labs Fleece Jacket',
  'Sauce Labs Onesie',
  'Test.allTheThings() T-Shirt (Red)',
] as const;

export type ProductName = (typeof catalogProductNames)[number];

/** Two different products for the cart scenario: the first is removed, the second must remain. */
export const cartScenario = {
  productToRemove: 'Sauce Labs Backpack',
  productToKeep: 'Sauce Labs Bike Light',
} as const satisfies Record<string, ProductName>;

/**
 * Approved product photos for bini's reference comparison, under tests/vision/references/.
 * Add a product here to have it compared on every run.
 */
export const productReferenceImages: Partial<Record<ProductName, string>> = {
  'Sauce Labs Backpack': 'tests/vision/references/sauce-labs-backpack.png',
};
