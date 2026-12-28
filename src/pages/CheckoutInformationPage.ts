import type { Locator, Page } from '@playwright/test';
import { Logger } from '../logger.js';
import type { Customer } from '../models/Customer.js';

const log = new Logger('checkout-information-page');

export class CheckoutInformationPage {
  readonly firstNameInput: Locator;
  readonly lastNameInput: Locator;
  readonly postalCodeInput: Locator;
  readonly continueButton: Locator;
  readonly errorMessage: Locator;

  constructor(page: Page) {
    this.firstNameInput = page.getByRole('textbox', { name: 'First Name' });
    this.lastNameInput = page.getByRole('textbox', { name: 'Last Name' });
    this.postalCodeInput = page.getByRole('textbox', { name: 'Zip/Postal Code' });
    this.continueButton = page.getByRole('button', { name: 'Continue' });
    this.errorMessage = page.getByTestId('error');
  }

  async fillCustomer({ firstName, lastName, postalCode }: Customer): Promise<void> {
    await log.step(
      'fill customer information',
      async () => {
        await this.firstNameInput.fill(firstName);
        await this.lastNameInput.fill(lastName);
        await this.postalCodeInput.fill(postalCode);
      },
      { data: { firstName, lastName, postalCode } },
    );
  }

  async continue(): Promise<void> {
    await log.step('continue to the overview', () => this.continueButton.click());
  }
}
