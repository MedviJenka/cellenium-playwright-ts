# PLAN – SauceDemo E2E framework (Playwright + TypeScript) with bini vision

## 1. Findings from inspecting https://www.saucedemo.com

| Area | Observation | Consequence |
|---|---|---|
| Selectors | Every interactive element has a `data-test` attribute (`username`, `inventory-item`, `shopping-cart-badge`, `subtotal-label`, ...). Inputs have placeholders, the sort `<select>` has `aria-label="Sort products"`, buttons have visible text. | `testIdAttribute: 'data-test'`. Prefer `getByRole` (buttons, combobox, text inputs), fall back to `getByTestId`. The password input has no `textbox` role, so it uses `getByTestId`. |
| Product cards | Inventory, cart and checkout overview all render items as `[data-test=inventory-item]` with `inventory-item-name` / `inventory-item-price` inside. | One `ProductCardComponent` serves all three pages. |
| Auth state | Login sets one cookie, `session-username=<user>`, valid 10 minutes. The cart lives in `localStorage['cart-contents']`. | A setup project logs in once per role and saves `storageState` to `.auth/` (git-ignored). The state is captured before anything is added to the cart, so every test starts with an empty cart in a fresh context. |
| Route guard | Unauthenticated access to any inner page redirects to `/` with `Epic sadface: You can only access '<path>' when you are logged in.` | Security suite: data-driven route-guard tests. |
| Error messages | Locked out: `Epic sadface: Sorry, this user has been locked out.` · bad password / unknown user: `Epic sadface: Username and password do not match any user in this service` · empty: `Epic sadface: Username is required` · empty password: `Epic sadface: Password is required` | Data-driven negative login tests with exact messages. |
| Checkout | Overview shows `Item total: $39.98`, tax, total. Complete page header: `Thank you for your order!` | Prices are parsed to integer cents. |

### Confirmed `problem_user` defects (reproduced by script, compared with `standard_user`)

1. Every inventory image is the same placeholder (`sl-404`, a dog photo).
2. **Add to cart** does nothing for Bolt T-Shirt, Fleece Jacket and Test.allTheThings() T-Shirt (Red).
3. **Remove** on the inventory page does nothing (badge keeps its count).
4. Sorting by price (low to high) does not reorder products.
5. Typing in **Last Name** writes into **First Name**; continuing fails with `Error: Last Name is required`.
6. Clicking the **Sauce Labs Backpack** title opens the **Fleece Jacket** details page (`id=5` instead of `id=4`).

### Confirmed security weaknesses (all users)

1. Forging the `session-username=standard_user` cookie opens the inventory with no password.
2. The session cookie is neither `HttpOnly` nor `Secure`.
3. The page is served without `X-Frame-Options` or a CSP `frame-ancestors` (clickjacking).

Things that hold up (passing security tests): route guards on all six inner pages, logout clears the cookie and the back button cannot restore the session, XSS payloads in login fields are rendered as text and never executed, quote characters are rejected as plain text (SauceDemo has no backend, so this is input handling, not SQL injection), the password is masked, usernames are case-sensitive, and a forged cookie for `locked_out_user` is still rejected.

## 2. Architecture

The repository already hosts the **cellenium** library (`src/`, published to npm). The assignment lives next to it so that
bini (`src/vision.ts`) is used directly from source, but outside `src/` so it is never shipped in the library build.

```
saucedemo/                     framework code (not tests)
  pages/                       one class per page; locators + user intents, no assertions
  components/                  HeaderComponent, ProductCardComponent (shared by 3 pages)
  fixtures/auth.fixture.ts     `authenticatedAs` option -> storageState; `sessionFor()` extra isolated contexts
  fixtures/test.fixture.ts     page-object injection + `bini` fixture
  vision/bini.ts               bini: product-photo-vs-title verdicts on top of cellenium's analyzeImages()
  data/ models/ utils/         typed test data, interfaces, integer-cent price helpers
tests/saucedemo/
  auth.setup.ts                logs in standard_user + problem_user once, writes .auth/*.json
  authentication/ inventory/ cart/ checkout/ security/   functional suites (chromium + firefox)
  visual/                      toHaveScreenshot baselines per browser
  vision/                      bini on standard_user (positive control, needs OPENAI_API_KEY)
  regression/                  @known-defect tests: problem_user (DOM + bini) and security weaknesses
  api/                         jsonplaceholder via the `request` fixture
```

Key decisions

- **Composition, no BasePage.** Pages own a `HeaderComponent`; product lists are `ProductCardComponent`s. Nothing is inherited.
- **Assertions stay in specs.** Page objects return locators and data (`Product[]`, cents), specs assert with web-first `expect`.
- **Auth through fixtures.** `test.use({ authenticatedAs: null })` gives a clean, unauthenticated context (login + security suites); the default is `standard`. Regression uses `problem`.
- **Known defects fail honestly.** Regression tests assert the *correct* behavior and live in a separate `regression` project, excluded from `npm test`. In CI the job runs with `continue-on-error` so the defect report stays visible without blocking merges. No `test.fail()`: it would also turn infrastructure errors (e.g. an OpenAI outage) into "passes".
- **bini.** `analyzeImages()` is extracted from `runVisionAgent()` so any Zod schema can be requested. bini screenshots a product card, asks the model whether the photo depicts the titled product, attaches screenshot + verdict to the HTML report and returns a typed verdict. The DOM regression test needs `standard_user` as an oracle; bini needs no oracle. The `bini` fixture skips the test when no OpenAI key is configured.
- **Visual baselines are platform-specific** (fonts). Local Windows baselines are committed; the CI visual job runs only when Linux baselines exist and can generate them through `workflow_dispatch`.
- **TypeScript 6.0** instead of 7: typescript-eslint does not support TS 7 yet.

## 3. Tasks

1. Tooling: TS 6, ESLint (typescript-eslint, playwright plugin), Prettier, npm scripts, `.env.example`.
2. Generalize `src/vision.ts` (`analyzeImages`), keep unit tests green.
3. Models, data, `priceUtils`.
4. Components and pages.
5. Fixtures + auth setup project.
6. Specs: authentication, sorting, cart, checkout, security.
7. Visual, API, bini, regression.
8. `playwright.config.ts` projects, GitHub Actions `playwright.yml`.
9. Run everything on Chromium + Firefox, typecheck, lint, repeat runs for isolation, fresh install check.
10. BUGS.md, README.md, final summary.
