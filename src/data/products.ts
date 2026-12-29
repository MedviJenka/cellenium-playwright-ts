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

/** Image file of the dog placeholder that broken accounts render instead of a product photo. */
export const PLACEHOLDER_IMAGE = /sl-404/;

/**
 * Approved product photos for bini's reference comparison, under tests/vision/references/.
 * Every catalog product needs one: a missing entry is a type error.
 */
export const productReferenceImages: Record<ProductName, string> = {
  'Sauce Labs Backpack': 'tests/vision/references/sauce-labs-backpack.png',
  'Sauce Labs Bike Light': 'tests/vision/references/bike-lite.png',
  'Sauce Labs Bolt T-Shirt': 'tests/vision/references/black-tshirt.png',
  'Sauce Labs Fleece Jacket': 'tests/vision/references/fleece-jacket.png',
  'Sauce Labs Onesie': 'tests/vision/references/white-onesie.png',
  'Test.allTheThings() T-Shirt (Red)': 'tests/vision/references/red-women-sweater.png',
};

/**
 * SauceDemo knowledge for bini's generic checks: what a product card is and how to judge its photo.
 * bini itself is app-agnostic; tests pass this as `context`.
 */
export const productCardContext =
  'One product card from an online clothing and accessories store: a product photo, a title, a description, ' +
  'a price and a button. An animal or a different kind of product in the photo is wrong. ' +
  'Ignore colour or styling differences when the product type is clearly right.';

/** The expectation bini checks a card's photo against. */
export const productPhotoExpectation = (productName: string): string =>
  `The product photo on this card shows "${productName}", the product named by its title and description.`;

/** The expectation bini compares a card's photo with its approved reference against. */
export const productReferenceExpectation = (productName: string): string =>
  `Both images should show "${productName}": same kind of item, same model, same colour and shape.`;
