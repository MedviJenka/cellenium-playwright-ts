import type { Locator, Page } from '@playwright/test';
import { HeaderComponent } from '../components/HeaderComponent.js';

export class CheckoutCompletePage {
  readonly header: HeaderComponent;
  readonly confirmationHeader: Locator;

  constructor(page: Page) {
    this.header = new HeaderComponent(page);
    this.confirmationHeader = page.getByTestId('complete-header');
  }
}
