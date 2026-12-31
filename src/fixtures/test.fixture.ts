import { expect } from '@playwright/test';
import { CartPage } from '../pages/CartPage.js';
import { CheckoutCompletePage } from '../pages/CheckoutCompletePage.js';
import { CheckoutInformationPage } from '../pages/CheckoutInformationPage.js';
import { CheckoutOverviewPage } from '../pages/CheckoutOverviewPage.js';
import { InventoryPage } from '../pages/InventoryPage.js';
import { LoginPage } from '../pages/LoginPage.js';
import { Bini, isBiniConfigured } from '../ai/bini/bini.js';
import { test as authTest } from './auth.fixture.js';

export interface PageFixtures {
  loginPage: LoginPage;
  inventoryPage: InventoryPage;
  cartPage: CartPage;
  checkoutInformationPage: CheckoutInformationPage;
  checkoutOverviewPage: CheckoutOverviewPage;
  checkoutCompletePage: CheckoutCompletePage;
  /** Vision checks. A test that requests bini is skipped when no OpenAI model/key is configured. */
  bini: Bini;
}

/** Page objects are created per test from that test's isolated `page`; nothing is shared. */
export const test = authTest.extend<PageFixtures>({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  inventoryPage: async ({ page }, use) => use(new InventoryPage(page)),
  cartPage: async ({ page }, use) => use(new CartPage(page)),
  checkoutInformationPage: async ({ page }, use) => use(new CheckoutInformationPage(page)),
  checkoutOverviewPage: async ({ page }, use) => use(new CheckoutOverviewPage(page)),
  checkoutCompletePage: async ({ page }, use) => use(new CheckoutCompletePage(page)),
  bini: async ({}, use, testInfo) => {
    testInfo.skip(!isBiniConfigured(), 'bini needs OPENAI_MODEL and OPENAI_API_KEY');
    await use(new Bini(testInfo));
  },
});

export { expect };
