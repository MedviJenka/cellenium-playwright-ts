# Playwright Automation Developer – Answers, Parts A–C

Candidate: Jenia Petrusenko
Practical task (Part D): https://github.com/MedviJenka/cellenium-playwright-ts – see the "SauceDemo test suite" section of the README.

---

## Part A – Experience and methodology

### A1. Stable and maintainable tests

What keeps a suite healthy for years:

- **Locators that follow the user, not the DOM.** `getByRole`, `getByLabel`, `getByTestId` on dedicated `data-test` attributes. A CSS chain like `div:nth-child(3) > button` breaks on the first layout change.
- **Web-first assertions and auto-waiting.** `await expect(locator).toHaveText(...)` retries until the condition holds. No `waitForTimeout`: a fixed sleep is either too short (flaky) or too long (slow), and usually both.
- **Independent tests.** Every test gets a fresh browser context and builds its own state (login through a saved `storageState`, data through fixtures or the API). No test depends on another test's order or leftovers, so the suite can run in parallel and any single test can be re-run alone.
- **One place for each kind of knowledge.** Page objects own locators and user actions; specs own assertions; test data lives in data files; environment settings live in config / `.env`. When the UI changes, one file changes.
- **Readable tests.** A test reads like the scenario: `login → add two products → remove one → badge shows 1`. `test.step` names make the report readable to someone who did not write the test.
- **Zero tolerance for flakiness.** A flaky test is treated as a bug and fixed or quarantined the same week.

What makes a suite fall apart: brittle selectors, sleeps, shared state between tests (`beforeAll` + one shared `page`), copy-pasted setup instead of fixtures, assertions that cannot fail (`if visible then console.log`), retries used to hide flakiness, and nobody owning red builds, so the team learns to ignore them.

### A2. What runs when

The rule: the closer to the developer, the faster and more targeted; the closer to production, the broader.

| Stage | What runs | Why |
|---|---|---|
| Developer's machine / pre-commit | Lint, typecheck, unit tests for the changed module, the relevant specs (`npx playwright test tests/cart`) | Feedback in seconds, before anyone else is affected |
| Pull request | Lint, typecheck, unit + API tests, then the critical E2E smoke/functional suite on Chromium and Firefox in parallel | Blocks the merge if something important broke. Must stay under ~10–15 minutes or people stop waiting for it |
| After merge to main | Full functional suite, visual comparison | Catches what the PR subset missed |
| Nightly | Everything: all browsers, regression for known defects, long/expensive suites (visual, AI-based checks), flaky-test detection with `--repeat-each` | Expensive tests that do not need to block every PR |
| Staging / pre-release | Smoke on the deployed build, with real integrations | Proves the deployment, not just the code |
| Production | A small read-only smoke / synthetic monitoring | Proves it is up for users; never writes real data |

In my SauceDemo project this is exactly the split: PR workflow = typecheck, lint, API, then Chromium + Firefox; known-defect regression is reported but non-blocking; a daily workflow runs everything including the AI vision suite.

### A3. When tests fail

1. **Look at the evidence before the code.** Playwright's HTML report with the trace (`trace: 'retain-on-failure'`), screenshot and video. The trace shows the DOM, network and console at every step, so most failures are understood without re-running.
2. **Classify the failure:**
   - real product bug → reproduce manually, open a bug with steps and evidence, keep the test red (or move it to a known-defect project) until fixed;
   - test defect (wrong locator, wrong expectation after an intended change) → fix the test;
   - environment / data / infrastructure (site down, expired account, network) → fix the environment; the test was right.
3. **Check the pattern:** one browser or all? since which commit? only in CI or also locally? only in parallel runs? That usually points straight at the cause.

Intermittent tests:

- Prove it first: `npx playwright test <file> --repeat-each=20 --retries=0`, on the same browser and worker count as CI.
- Find the root cause. In my experience it is almost always one of: a race with the app (clicking before handlers attach, asserting before data loads), shared state between tests, test data collisions in parallel runs, or animations.
- Fix the cause with a web-first wait on the real condition, isolated data, or a fresh context – never with a sleep, a bigger timeout or more retries.
- If it cannot be fixed today, quarantine it (separate project/tag, ticket with an owner) so the main suite stays trusted. A retry in CI is fine as a safety net for real network blips, but the report must still mark the test as flaky so it is not forgotten.

### A4. What to automate

I automate what is **repeated, important and deterministic**: critical user journeys (login, purchase, payment), business rules with many combinations (pricing, permissions, validation), regressions of bugs we already had, and smoke checks for every deployment.

Choosing the layer – the lowest one that proves the behaviour:

- **Unit:** calculations, parsing, validation rules, edge cases and data-driven tables. Milliseconds each, so I cover every boundary here.
- **API:** business logic, permissions, contracts, error codes, data setup for UI tests. Fast and stable, no rendering.
- **UI / E2E:** only what needs a real browser – the main user flows, integration of front and back, things the user sees. Few and valuable, because they are the slowest and most fragile.

What I leave out (or keep manual): one-time features, UI that changes every sprint, exploratory and usability judgement ("does this look right?"), real payments / emails / third-party flows we cannot control (I mock them at the boundary instead), and things that cost more to maintain than they save. Visual checks I automate only for a few stable, important screens.

### A5. Value and teamwork

How I know automation brings value:

- it catches bugs before production (I track bugs found by automation vs. escaped to production);
- the team trusts it: a red build means a real problem, and developers stop the line for it;
- the time from commit to feedback is short, and releases need less manual regression;
- the flaky rate is near zero and stays there.

How I make it part of the process:

- I join refinement / planning and turn acceptance criteria into test cases before the feature is coded, so testability (e.g. `data-test` attributes, API hooks for test data) is designed in, not requested afterwards.
- Tests run on every PR and the result is visible in the PR; a feature is "done" when its tests exist and pass.
- Developers can run and extend the tests: clear README, one-command run, readable reports. I review their test code and they review mine.
- When automation finds a bug, I hand over a clear report with the trace and steps, so the fix is fast – that is what builds trust between QA and development.

---

## Part B – Code review

| Line | Problem | Why it is a problem | Fix |
|---|---|---|---|
| 3 | `let page;` shared at module level, no type | Tests share one page and depend on each other's state and order; cannot run in parallel or alone. Implicit `any`. | Use the built-in `page` fixture: each test gets a fresh, isolated page |
| 5–8 | `beforeAll` with `browser.newPage()` | Same shared state; the page is never closed (leak); `beforeAll` runs once per worker, so state leaks between tests | `beforeEach` with the `page` fixture, or no hook at all |
| 7 | Hard-coded full URL | Cannot run against staging / another environment | `baseURL` in `playwright.config.ts`, `page.goto('/')` |
| 11 | `page.click(...)` with a long CSS chain `#root > div > div:nth-child(2) > ... nth-child(3) > button` | Breaks on any layout change; does not say *which* product is clicked; `page.click` is the old API | `page.getByRole('button', { name: 'Add to cart' })` inside a product located by name, or `getByTestId`; locator API `locator.click()` |
| 12 | `waitForTimeout(3000)` | Fixed sleep: flaky when the app is slower, wastes 3 s when it is faster | Remove; use a web-first assertion that waits for the result |
| 13 | `page.$eval('.cart-count', el => el.textContent)` | Reads the value once with no waiting or retry; `$eval` is discouraged; `textContent` can be `null` and may contain whitespace | `await expect(cartBadge).toHaveText('1')` – retries until true |
| 14 | `expect(count).toBe('1')` | Non-retrying assertion on a snapshot value, so it is timing-dependent | Same web-first assertion as above |
| 10, 17 | Second test depends on the first (product already in the cart) | Running `checkout` alone, or in a different order / worker, fails | Each test prepares its own state (fixture, API or UI steps) |
| 18 | `text=Cart` legacy text selector | May match several elements (strict mode) or a different "Cart" text | `page.getByRole('link', { name: 'Cart' })` |
| 19–20 | Hard-coded email and password in the test | Secret in source control; cannot change per environment | Read from environment / `.env` (git-ignored) through a data module or fixture |
| 19–20 | Checkout flow written inline | Duplicated in every test that needs it; one UI change = many edits | Page Object (`CartPage`, `CheckoutPage`) with intent methods |
| 21 | `page.click('button')` | Clicks whatever button is first; strict-mode violation if there are several | `getByRole('button', { name: 'Place order' })` |
| 22–24 | `if (await page.isVisible('.success')) console.log('passed')` | **The test can never fail.** If the success message is missing, the test still passes. `isVisible` does not wait. `console.log` is not an assertion | `await expect(page.getByText('Thank you for your order')).toBeVisible()` – and assert the order details, not only the message |
| 17 | Test name `checkout` | Does not say what is verified | `'logged-in user can complete checkout with one product'` |
| — | No `test.step`, no traceability, no cleanup | Hard to read the report | Steps, clear names; fixtures handle cleanup |

Fixed version:

```ts
// playwright.config.ts: use: { baseURL: process.env.BASE_URL ?? 'https://shop.example.com', testIdAttribute: 'data-test' }

import { test as base, expect, type Page } from '@playwright/test';

class ShopPage {
  constructor(private readonly page: Page) {}
  readonly cartBadge = this.page.getByTestId('cart-count');

  async goto() {
    await this.page.goto('/');
  }
  async addToCart(productName: string) {
    await this.page.getByTestId('product').filter({ hasText: productName })
      .getByRole('button', { name: 'Add to cart' }).click();
  }
  async openCart() {
    await this.page.getByRole('link', { name: 'Cart' }).click();
  }
}

class CheckoutPage {
  constructor(private readonly page: Page) {}
  readonly successMessage = this.page.getByText('Thank you for your order');

  async placeOrder(email: string, password: string) {
    await this.page.getByLabel('Email').fill(email);
    await this.page.getByLabel('Password').fill(password);
    await this.page.getByRole('button', { name: 'Place order' }).click();
  }
}

const test = base.extend<{ shop: ShopPage; checkout: CheckoutPage }>({
  shop: async ({ page }, use) => {
    const shop = new ShopPage(page);
    await shop.goto();
    await use(shop);
  },
  checkout: async ({ page }, use) => use(new CheckoutPage(page)),
});

const customer = {
  email: process.env.TEST_USER_EMAIL ?? '',
  password: process.env.TEST_USER_PASSWORD ?? '',
};

test('adding a product updates the cart badge', async ({ shop }) => {
  await shop.addToCart('Blue T-Shirt');
  await expect(shop.cartBadge).toHaveText('1');
});

test('customer completes checkout with one product', async ({ shop, checkout }) => {
  await test.step('add a product and open the cart', async () => {
    await shop.addToCart('Blue T-Shirt');
    await expect(shop.cartBadge).toHaveText('1');
    await shop.openCart();
  });

  await test.step('place the order', async () => {
    await checkout.placeOrder(customer.email, customer.password);
  });

  await expect(checkout.successMessage).toBeVisible();
});
```

(Product name, labels and `data-test` values are assumptions about the demo shop; in a real project I would check them against the DOM first.)

---

## Part C – Thinking and planning

### C1. A new system with no automation – first 5 steps

1. **Understand the product and the risk.** Talk to product and developers, read the specs, use the system myself. List the critical flows: where money, data or customers are lost if it breaks (login, purchase, core business action), and where bugs historically come from.
2. **Build the skeleton and CI on day one.** Playwright + TypeScript project, config for environments (`baseURL`, `.env`), Page Object structure, fixtures for auth, HTML report with traces, and a pipeline that runs on every PR. Small, but running from the start.
3. **Smoke tests for the critical path.** 5–10 E2E tests: the system is up, a user can log in, and can complete the main business flow. This gives value in the first week.
4. **API tests and test-data strategy.** Cover business rules at the API layer, and create test data through the API (or seeding) so UI tests are fast and independent.
5. **Expand by risk, measure, and agree on the process.** Add coverage in order of risk × frequency of use × change rate; add a regression test for every bug found; agree with the team that red builds stop the line and that new features come with tests.

How I decide what first: **risk-based** – business impact if it breaks × how often it is used × how often the code changes. Stable, critical, frequently used flows first; rarely used or constantly changing UI last.

### C2. Architecture for 500 tests and 5 developers

```text
playwright.config.ts        projects: setup, chromium, firefox, api, visual, regression
src/
  pages/                    one Page Object per page: locators + user actions, no assertions
  components/               shared UI parts (header, product card, table, modal)
  fixtures/                 test.extend: page objects, authenticated roles (storageState), API clients, test data
  api/                      typed API clients used for tests and for data setup
  data/                     test data and factories (builders that generate unique data per test)
  models/                   TypeScript types (User, Product, Order)
  utils/                    small pure helpers (prices, dates)
tests/
  auth.setup.ts             logs in once per role and saves storageState
  <feature>/                one folder per business area: auth/, cart/, checkout/ ...
  api/  visual/  regression/
.env.example                every variable documented; real .env is git-ignored; secrets from CI secrets
.github/workflows/          PR pipeline (lint, typecheck, API, E2E sharded), nightly full run
```

Rules that make it scale for 5 people:

- **Folders by feature**, so people rarely edit the same files; ownership per area (CODEOWNERS).
- **Composition over a giant `BasePage`**: shared components instead of deep inheritance.
- **Fixtures, not hooks**, for setup: one `test` import that gives page objects, logged-in users and API clients.
- **Test data generated per test** (unique names/emails) so parallel runs never collide; no shared accounts that tests modify.
- **Environments only through config / env variables** – the same tests run on local, staging and CI.
- **Tags and projects** (`@smoke`, `@regression`, `@api`) to choose what runs where; **sharding** in CI to keep 500 tests under ~10 minutes.
- **Conventions enforced by tools**: ESLint (including `eslint-plugin-playwright`: no `waitForTimeout`, no focused tests), Prettier, strict TypeScript, code review for test code like for product code, and a short CONTRIBUTING guide.

### C3. A real case: a flaky test I fixed

*(Real case from my SauceDemo project, commit `31b8d4e`. Fill in a case from your previous job here if you remember one.)*

**The problem.** In my SauceDemo suite, the logout test passed every time on Chromium but sometimes failed on Firefox – about once in a dozen runs. The failure: the Logout link in the side menu was not visible, so the click timed out.

**Investigation.** I ran it with `--repeat-each=20 --retries=0 --project=firefox` to reproduce it reliably, then opened the trace of a failed run. The trace showed that the click on the menu button *did* happen and the button got focus, but the menu never opened. The click had landed right after the page loaded, before the React app attached its click handler. Chromium is fast enough that it almost never happened there.

**Fix.** A sleep before the click would have hidden the problem and slowed every test. Instead I made the action wait for its real outcome: click the menu button, then check that Logout is visible; if not, repeat. Playwright's `expect(...).toPass()` does this:

```ts
await expect(async () => {
  await this.menuButton.click();
  await expect(this.logoutButton).toBeVisible({ timeout: 1_000 });
}).toPass({ timeout: 10_000 });
await this.logoutButton.click();
```

It lives in the `HeaderComponent`, so every test that logs out got the fix in one place. After the change, 20 repeated runs on both browsers passed with zero retries.

**A real bug the suite caught in the same project.** For `visual_user`, the prices on the inventory page differ from the prices charged at checkout (BUG-008 in `BUGS.md`): the inventory shows random prices on each load (for example $199.77 for three products), while checkout charges the catalog prices ($89.97). The test captures the prices the customer saw on the inventory cards and compares them, in integer cents, with the overview prices and the Item total. It found that the customer is charged a different amount than displayed – the kind of bug that is invisible in a manual "does the page look fine" check but costs real money. I documented it with steps and evidence and kept a regression test that asserts the correct behaviour, so it turns green when the bug is fixed.
