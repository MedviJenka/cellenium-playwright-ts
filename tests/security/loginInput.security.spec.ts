import { loginInjectionPayloads } from '../../src/data/security.js';
import { users } from '../../src/data/users.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';

const CREDENTIALS_MISMATCH = 'Epic sadface: Username and password do not match any user in this service';

test.use({ authenticatedAs: null });

test.describe('Security: login form input handling @security', () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.goto();
  });

  for (const payload of loginInjectionPayloads) {
    test(`${payload.description} in both fields is rejected and never executed`, async ({ page, loginPage }) => {
      const dialogs: string[] = [];
      page.on('dialog', (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss();
      });

      await loginPage.login({ username: payload.value, password: payload.value });

      await expect(loginPage.errorMessage).toHaveText(CREDENTIALS_MISMATCH);
      await expect(page).toHaveURL('/');
      // Rendered as text: no element was injected and no script ran.
      await expect(loginPage.errorMessage.locator('img, script')).toHaveCount(0);
      expect(await page.evaluate(() => (window as Window & { __xss?: boolean }).__xss)).toBeUndefined();
      expect(dialogs).toEqual([]);
    });
  }

  test('password field masks its input', async ({ loginPage }) => {
    await expect(loginPage.passwordInput).toHaveAttribute('type', 'password');
  });

  test('usernames are case-sensitive', async ({ page, loginPage }) => {
    await loginPage.login({ username: users.standard.username.toUpperCase(), password: users.standard.password });

    await expect(loginPage.errorMessage).toHaveText(CREDENTIALS_MISMATCH);
    await expect(page).toHaveURL('/');
  });
});
