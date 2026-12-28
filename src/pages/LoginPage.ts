import type { Locator, Page } from '@playwright/test';
import { Logger } from '../logger.js';
import type { Credentials } from '../models/Credentials.js';

const log = new Logger('login-page');

export class LoginPage {
  readonly usernameInput: Locator;
  /** Password inputs have no ARIA textbox role, so the data-test id is the stable handle. */
  readonly passwordInput: Locator;
  readonly loginButton: Locator;
  readonly errorMessage: Locator;

  constructor(private readonly page: Page) {
    this.usernameInput = page.getByRole('textbox', { name: 'Username' });
    this.passwordInput = page.getByTestId('password');
    this.loginButton = page.getByRole('button', { name: 'Login' });
    this.errorMessage = page.getByTestId('error');
  }

  async goto(): Promise<void> {
    await log.step('open the login page', () => this.page.goto('/'));
  }

  /** The password is never logged. */
  async login({ username, password }: Credentials): Promise<void> {
    await log.step(`log in as "${username}"`, async () => {
      await this.usernameInput.fill(username);
      await this.passwordInput.fill(password);
      await this.loginButton.click();
    });
  }
}
