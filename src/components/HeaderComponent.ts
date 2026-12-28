import type { Locator, Page } from '@playwright/test';
import { Logger } from '../logger.js';

const log = new Logger('header');

/** App header shared by every page after login: cart link and badge, burger menu, page title. */
export class HeaderComponent {
  readonly cartLink: Locator;
  readonly cartBadge: Locator;
  readonly pageTitle: Locator;
  private readonly menuButton: Locator;
  private readonly logoutButton: Locator;

  constructor(page: Page) {
    this.cartLink = page.getByTestId('shopping-cart-link');
    this.cartBadge = page.getByTestId('shopping-cart-badge');
    this.pageTitle = page.getByTestId('title');
    this.menuButton = page.getByRole('button', { name: 'Open Menu' });
    this.logoutButton = page.getByRole('button', { name: 'Logout' });
  }

  async openCart(): Promise<void> {
    await log.step('open the cart from the header', () => this.cartLink.click());
  }

  async logout(): Promise<void> {
    await log.step('log out', async () => {
      await this.menuButton.click();
      await this.logoutButton.click();
    });
  }
}
