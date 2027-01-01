import type { Locator, Page } from '@playwright/test';
import { HeaderComponent } from '../components/HeaderComponent.js';
import { ProductCardComponent } from '../components/ProductCardComponent.js';
import { Logger } from '../logger.js';
import type { Product } from '../models/Product.js';

const log = new Logger('cart-page');

export class CartPage {
  readonly header: HeaderComponent;
  readonly cartItems: Locator;
  readonly itemNames: Locator;
  readonly checkoutButton: Locator;
  readonly continueShoppingButton: Locator;

  constructor(private readonly page: Page) {
    this.header = new HeaderComponent(page);
    this.cartItems = ProductCardComponent.allIn(page);
    this.itemNames = this.cartItems.getByTestId('inventory-item-name');
    this.checkoutButton = page.getByRole('button', { name: 'Checkout' });
    this.continueShoppingButton = page.getByRole('button', { name: 'Continue Shopping' });
  }

  async goto(): Promise<void> {
    await log.step('open the cart', () => this.page.goto('/cart.html'));
  }

  async removeProduct(productName: string): Promise<void> {
    await log.step(`remove "${productName}" from the cart`, () =>
      ProductCardComponent.named(this.page, productName).remove(),
    );
  }

  async readProducts(): Promise<Product[]> {
    const products = await ProductCardComponent.readAll(this.page);
    log.info(`read ${products.length} product(s) in the cart`, products);
    return products;
  }

  async checkout(): Promise<void> {
    await log.step('start checkout', () => this.checkoutButton.click());
  }

  async continueShopping(): Promise<void> {
    await log.step('continue shopping', () => this.continueShoppingButton.click());
  }
}
