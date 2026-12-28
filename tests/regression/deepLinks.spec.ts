import { protectedRoutes } from '../../src/data/security.js';
import { expect, test } from '../../src/fixtures/test.fixture.js';
import { knownDefect } from '../../src/utils/knownDefect.js';

// BUG-015: the site is served through the GitHub Pages 404 fallback, so every deep link answers 404
// even though the app then renders the page. Monitors and crawlers see a broken site.
test.describe('Deep links @known-defect', () => {
  test('every inner page answers 200', knownDefect('BUG-015', 'deep links return HTTP 404'), async ({ request }) => {
    for (const route of protectedRoutes) {
      const response = await request.get(route);

      expect.soft(response.status(), `GET ${route}`).toBe(200);
    }
  });
});
