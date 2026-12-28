import type { Locator, Page } from '@playwright/test';
import { ProductCardComponent } from '../components/ProductCardComponent.js';
import { Logger } from '../logger.js';
import type { Product } from '../models/Product.js';
import { parsePriceToCents } from '../utils/priceUtils.js';

const log = new Logger('checkout-overview-page');

export class CheckoutOverviewPage {
  readonly items: Locator;
  readonly itemTotalLabel: Locator;
  readonly taxLabel: Locator;
  readonly totalLabel: Locator;
  readonly finishButton: Locator;

  constructor(private readonly page: Page) {
    this.items = ProductCardComponent.allIn(page);
    this.itemTotalLabel = page.getByTestId('subtotal-label');
    this.taxLabel = page.getByTestId('tax-label');
    this.totalLabel = page.getByTestId('total-label');
    this.finishButton = page.getByRole('button', { name: 'Finish' });
  }

  async readProducts(): Promise<Product[]> {
    const products = await ProductCardComponent.readAll(this.page);
    log.info(`read ${products.length} product(s) in the overview`, products);
    return products;
  }

  /** "Item total: $39.98" -> 3998 */
  async readItemTotalCents(): Promise<number> {
    const cents = parsePriceToCents(await this.itemTotalLabel.innerText());
    log.info(`item total is ${cents} cents`);
    return cents;
  }

  /** "Tax: $7.20" -> 720 */
  async readTaxCents(): Promise<number> {
    const cents = parsePriceToCents(await this.taxLabel.innerText());
    log.info(`tax is ${cents} cents`);
    return cents;
  }

  /** "Total: $97.17" -> 9717 */
  async readTotalCents(): Promise<number> {
    const cents = parsePriceToCents(await this.totalLabel.innerText());
    log.info(`total is ${cents} cents`);
    return cents;
  }

  async finish(): Promise<void> {
    await log.step('finish the purchase', () => this.finishButton.click());
  }
}
