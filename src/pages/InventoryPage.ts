import type { Locator, Page } from '@playwright/test';
import { HeaderComponent } from '../components/HeaderComponent.js';
import { ProductCardComponent } from '../components/ProductCardComponent.js';
import { Logger } from '../logger.js';
import type { Product } from '../models/Product.js';

const log = new Logger('inventory-page');

export const INVENTORY_PATH = '/inventory.html';

export type SortOption = 'Name (A to Z)' | 'Name (Z to A)' | 'Price (low to high)' | 'Price (high to low)';

export class InventoryPage {
  readonly header: HeaderComponent;
  readonly productCards: Locator;
  readonly sortSelect: Locator;

  constructor(private readonly page: Page) {
    this.header = new HeaderComponent(page);
    this.productCards = ProductCardComponent.allIn(page);
    this.sortSelect = page.getByRole('combobox', { name: 'Sort products' });
  }

  async goto(): Promise<void> {
    await log.step('open the inventory', () => this.page.goto(INVENTORY_PATH));
  }

  productCard(productName: string): ProductCardComponent {
    return ProductCardComponent.named(this.page, productName);
  }

  async sortBy(option: SortOption): Promise<void> {
    await log.step(`sort products by "${option}"`, () => this.sortSelect.selectOption({ label: option }));
  }

  async addToCart(productNames: readonly string[]): Promise<void> {
    await log.step(`add ${productNames.length} product(s) to the cart`, async () => {
      for (const productName of productNames) {
        await this.productCard(productName).addToCart();
      }
    });
  }

  /** Name and price of every displayed product, in display order. */
  async readProducts(): Promise<Product[]> {
    const products = await ProductCardComponent.readAll(this.page);
    log.info(`read ${products.length} displayed product(s)`, products);
    return products;
  }
}
