import { SESSION_COOKIE } from '../../src/data/security.js';
import { users } from '../../src/data/users.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { knownDefect } from '../../src/utils/knownDefect.js';
import { INVENTORY_PATH } from '../../src/pages/InventoryPage.js';

// Known security weaknesses of SauceDemo (see BUGS.md). The assertions describe secure behaviour.

test.describe('Security weaknesses @known-defect @security', () => {
  test.describe('unauthenticated attacker', () => {
    test.use({ authenticatedAs: null });

    test(
      'a hand-made session cookie does not grant access',
      knownDefect('SEC-001', 'session forgery'),
      async ({ page, context, baseURL }) => {
        await context.addCookies([{ name: SESSION_COOKIE, value: users.standard.username, url: baseURL }]);

        await page.goto(INVENTORY_PATH);

        await expect(page).toHaveURL('/');
      },
    );

    test('pages refuse to be framed by other origins', knownDefect('SEC-003', 'clickjacking'), async ({ request }) => {
      const response = await request.get('/');
      const headers = response.headers();

      const framingDenied =
        /^(deny|sameorigin)$/i.test(headers['x-frame-options'] ?? '') ||
        /frame-ancestors/i.test(headers['content-security-policy'] ?? '');
      expect(framingDenied, `response headers: ${JSON.stringify(headers)}`).toBe(true);
    });
  });

  test(
    'the session cookie is HttpOnly and Secure',
    knownDefect('SEC-002', 'cookie flags'),
    async ({ context, page }) => {
      await page.goto(INVENTORY_PATH);
      const sessionCookie = (await context.cookies()).find((cookie) => cookie.name === SESSION_COOKIE);

      expect(sessionCookie).toMatchObject({ httpOnly: true, secure: true });
    },
  );
});
