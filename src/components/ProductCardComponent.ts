import type { Locator, Page } from '@playwright/test';
import type { Product } from '../models/Product.js';
import { parsePriceToCents } from '../utils/priceUtils.js';

/**
 * One product row. Inventory, cart and checkout overview render products with the same
 * `data-test="inventory-item"` markup, so this component serves all three pages.
 */
export class ProductCardComponent {
  readonly name: Locator;
  readonly price: Locator;
  readonly image: Locator;
  readonly addToCartButton: Locator;
  readonly removeButton: Locator;
  /** The button shown now: "Add to cart" or "Remove". */
  readonly actionButton: Locator;

  constructor(readonly root: Locator) {
    this.name = root.getByTestId('inventory-item-name');
    this.price = root.getByTestId('inventory-item-price');
    this.image = root.getByRole('img');
    this.addToCartButton = root.getByRole('button', { name: 'Add to cart' });
    this.removeButton = root.getByRole('button', { name: 'Remove' });
    this.actionButton = root.getByRole('button', { name: /^(Add to cart|Remove)$/ });
  }

  /** Every product card on the page. */
  static allIn(page: Page): Locator {
    return page.getByTestId('inventory-item');
  }

  /** The card whose title is exactly `productName`. */
  static named(page: Page, productName: string): ProductCardComponent {
    const title = page.getByTestId('inventory-item-name').getByText(productName, { exact: true });
    return new ProductCardComponent(ProductCardComponent.allIn(page).filter({ has: title }));
  }

  /** Name and price of every card currently rendered, in display order. */
  static async readAll(page: Page): Promise<Product[]> {
    const cards = await ProductCardComponent.allIn(page).all();
    return Promise.all(cards.map((card) => new ProductCardComponent(card).read()));
  }

  async read(): Promise<Product> {
    const [name, price] = await Promise.all([this.name.innerText(), this.price.innerText()]);
    return { name: name.trim(), priceCents: parsePriceToCents(price) };
  }

  async addToCart(): Promise<void> {
    await this.addToCartButton.click();
  }

  async remove(): Promise<void> {
    await this.removeButton.click();
  }

  async openDetails(): Promise<void> {
    await this.name.click();
  }
}
