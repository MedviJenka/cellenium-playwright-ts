# Playwright Guide: Fixtures, Best Practices, and Google Practice

A hands-on guide to Playwright Test with TypeScript, the stack this repo uses. You build a small test suite against google.com as you go.

**Contents**

1. [Before you start: what Google allows](#1-before-you-start-what-google-allows)
2. [Setup and first test](#2-setup-and-first-test)
3. [The object model](#3-the-object-model)
4. [Fixtures](#4-fixtures)
5. [Locators, assertions, and waiting](#5-locators-assertions-and-waiting)
6. [Best practices](#6-best-practices)
7. [Practice exercises on Google](#7-practice-exercises-on-google)
8. [Debugging](#8-debugging)
9. [How this maps to Cellenium](#9-how-this-maps-to-cellenium)
10. [Troubleshooting](#10-troubleshooting)

All the code in the practice suite was run against the live google.com on 2026-12-28, with Playwright 1.66.1 and Chromium: all 19 tests passed, plus the failure that Exercise 9 triggers on purpose. Google changes its pages often, so a locator may eventually need updating. Fixing one is good practice.

## 1. Before you start: what Google allows

| Target | What happens with a fresh automated browser | How you practice |
| --- | --- | --- |
| Homepage, links, search box | Works | Real site |
| Autocomplete suggestions | Works | Real site |
| Search results (`/search`) | Redirects to a CAPTCHA page at `/sorry/` | **Mocked** with `page.route` |
| Google account sign-in | Not attempted in this guide | Don't automate it. Use a fake cookie (Exercise 8) |

Google blocks automated searches on purpose, and its `robots.txt` disallows `/search`. Don't try to get around the CAPTCHA with stealth plugins or similar tricks. Mocking the results page is the better exercise anyway, because controlling the network is one of Playwright's most useful skills.

Keep runs small and don't loop tests against the site. If you see `/sorry/` on the homepage, your IP is being rate limited, so wait a while before trying again.

> Google is only a practice target. A real suite tests applications you own, because a third party's site can change or block you at any time and your tests would fail for reasons unrelated to your code.

## 2. Setup and first test

The dependencies are already in this repo. You only need them installed and the browser downloaded, once:

```powershell
npm ci
npx playwright install chromium
```

Create a `practice/` folder in the repo root with its own config, `practice/playwright.config.ts`:

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  outputDir: '../test-results/practice',
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    locale: 'en-US',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
});
```

Then add `practice/first.spec.ts`:

```ts
import { chromium, expect, test } from '@playwright/test';

test('first', async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('https://www.google.com/?hl=en');
  await expect(page).toHaveTitle('Google');
  await browser.close();
});
```

```powershell
npx playwright test -c practice first
```

This works, but every test would repeat the setup, and a failure would skip `browser.close()`. Fixtures solve both problems. You can delete this file once you reach Section 4.

The repo's own `playwright.config.ts` only looks in `tests/unit` and `tests/e2e`, so `practice/` stays out of `npm test` and CI. Always pass `-c practice` to run it. `test-results/` is already in `.gitignore`; add `practice/` too if you don't want to commit it.

This repo's `package.json` sets `"type": "module"`, so relative imports need a `.js` suffix even though the file is `.ts`: `import { GooglePage } from './googlePage.js'`.

## 3. The object model

```text
Playwright       the driver process
└── Browser      a Chromium, Firefox, or WebKit process (slow to start)
    └── BrowserContext   an isolated profile: cookies, storage (cheap to create)
        └── Page         one tab
            └── Locator  a description of how to find an element
```

Two ideas matter most:

- **Contexts provide isolation.** Each one acts like a fresh incognito profile, so give every test its own context and share the browser. Playwright Test's built-in fixtures already do this.
- **Locators are lazy.** Creating one doesn't touch the page. Playwright finds the element each time you use the locator, so it doesn't go stale the way a Selenium `WebElement` can.

## 4. Fixtures

A fixture prepares something a test needs. A test requests it by destructuring it from the first argument, `async ({ page }) => { ... }`, and Playwright Test sets it up. Fixtures are lazy: one that no test requests never runs.

### 4.1 Setup and teardown with `use`

```ts
const test = base.extend<{ cleanContext: BrowserContext }>({
  cleanContext: async ({ browser }, use) => {
    const context = await browser.newContext(); // setup
    await use(context);                          // the test runs here
    await context.close();                       // teardown
  },
});
```

Teardown runs even when the test fails. It doesn't run if the setup itself throws before reaching `use`.

### 4.2 Scopes

Scope controls how long a fixture's value lives. Playwright Test has two:

| Scope | Created once per | Good for |
| --- | --- | --- |
| `test` (default) | test | Context, page, anything with state |
| `worker` | worker process | Expensive shared resources, such as the browser |

There is no file or session scope. Each worker is its own process, so a worker fixture runs once **per worker**, and a worker is restarted after a test fails. A worker fixture can't depend on a test fixture.

See the order for yourself with `practice/scopes.spec.ts`:

```ts
import { test as base } from '@playwright/test';

const test = base.extend<{ testFixture: void }, { workerFixture: void }>({
  workerFixture: [
    async ({}, use) => {
      console.log('WORKER setup');
      await use();
      console.log('WORKER teardown');
    },
    { scope: 'worker' },
  ],
  testFixture: async ({ workerFixture }, use) => {
    console.log('  TEST setup');
    await use();
    console.log('  TEST teardown');
  },
});

test('one', ({ testFixture }) => {
  console.log('    test one');
});

test('two', ({ testFixture }) => {
  console.log('    test two');
});
```

```powershell
npx playwright test -c practice scopes --workers=1
```

```text
WORKER setup
  TEST setup
    test one
  TEST teardown
  ✓  1 practice\scopes.spec.ts:19:1 › one (3ms)
  TEST setup
    test two
  TEST teardown
  ✓  2 practice\scopes.spec.ts:23:1 › two (1ms)
WORKER teardown
```

Teardown runs in reverse order of setup, and the test fixture runs once for each test.

### 4.3 The Playwright fixture stack

Playwright Test ships `playwright`, `browser`, `context`, and `page` as built-in fixtures, and you configure them in the config's `use` block instead of writing them yourself. The practice config from Section 2 already gives every context an English locale and a fixed viewport, and records a trace only when a test fails (`trace: 'retain-on-failure'`).

On top of the built-ins, the exercises use one custom fixture. Save it as `practice/fixtures.ts`:

```ts
import { test as base } from '@playwright/test';
import { GooglePage } from './googlePage.js';

export const test = base.extend<{ google: GooglePage }>({
  google: async ({ page }, use) => {
    await use(await new GooglePage(page).open());
  },
});

export { expect } from '@playwright/test';
```

Requesting `google` builds the whole chain:

```text
playwright (worker) → browser (worker) → context (test) → page (test) → google (test)
```

The practice config uses the `list` reporter; add `--reporter=html` to a run, then open the report with `npx playwright show-report`. It lists each fixture's setup and teardown as `Fixture "…"` steps under **Before Hooks** and **After Hooks**.

The `google` fixture wraps a **page object**, a class that keeps a page's locators and actions in one place. Save this as `practice/googlePage.ts`:

```ts
import { test, type Locator, type Page } from '@playwright/test';

export class GooglePage {
  static readonly URL = 'https://www.google.com/?hl=en';

  readonly searchBox: Locator;
  readonly suggestions: Locator;
  readonly privacyLink: Locator;

  constructor(readonly page: Page) {
    this.searchBox = page.getByRole('combobox', { name: 'Search' });
    this.suggestions = page.getByRole('option');
    this.privacyLink = page.getByRole('link', { name: 'Privacy' });
  }

  async open(): Promise<this> {
    // Some regions show a consent dialog. This clicks it whenever it appears.
    await this.page.addLocatorHandler(this.page.getByRole('button', { name: 'Accept all' }), (button) => button.click());
    await this.page.goto(GooglePage.URL);
    test.info().skip(this.page.url().includes('/sorry/'), 'Google is rate limiting this IP; try again later');
    return this;
  }

  async search(query: string): Promise<void> {
    await this.searchBox.fill(query);
    await this.searchBox.press('Enter');
  }
}
```

`test.info()` returns the running test, so the skip works from inside a fixture or a page object. No consent dialog appeared when this guide was tested, so the handler is untested on the real site. If yours appears with different wording, change the button name.

### 4.4 Other fixture patterns

**Data-driven tests** are plain loops. Declare one `test()` for each value and give each a unique title:

```ts
for (const name of ['Gmail', 'Images']) {
  test(`homepage link ${name} is visible`, async ({ google }) => {
    await expect(google.page.getByRole('link', { name })).toBeVisible();
  });
}
```

**Option fixtures** take a value that each file or `describe` block sets with `test.use`. This repo's `engine` fixture works this way:

```ts
export const test = base.extend<{ screenName: string | undefined; engine: PageEngine }>({
  screenName: [undefined, { option: true }],
  engine: async ({ page, screenName }, use) => {
    await use(new PageEngine(page, { screen: screenName }));
  },
});

test.use({ screenName: 'PlaywrightHome' });
```

**Factory fixtures** return a function, so the test decides the inputs. See Exercise 6.

**Auto fixtures** (`{ auto: true }`) run for every test without being requested. Use them sparingly, because they hide what a test depends on. One that requests `context` starts a browser for every test that uses its `test` object, including tests that don't need one:

```ts
const test = base.extend<{ shortActionTimeout: void }>({
  shortActionTimeout: [
    async ({ context }, use) => {
      context.setDefaultTimeout(10_000);
      await use();
    },
    { auto: true },
  ],
});
```

For this particular case, `use: { actionTimeout: 10_000 }` in the config is simpler.

**Built-in fixtures and test info** worth knowing:

| Name | Gives you |
| --- | --- |
| `page`, `context`, `browser` | A fresh page and context for each test, and the worker's shared browser |
| `request` | An `APIRequestContext` for HTTP calls without a page |
| `browserName` | `chromium`, `firefox`, or `webkit` for the current project |
| `testInfo` (second argument) | Details of the running test: `testInfo.outputPath()` for a unique per-test folder, `testInfo.attach()`, `testInfo.retry` |

### 4.5 Configuring the built-in fixtures

There is no separate plugin to install: the runner and its fixtures come with `@playwright/test`. Set options for the whole suite in the config's `use` block, for one file or `describe` block with `test.use`, or for one run on the command line:

```powershell
npx playwright test -c practice --headed --project chromium --trace on
```

```ts
test.use({ locale: 'en-GB', viewport: { width: 375, height: 667 } });
```

## 5. Locators, assertions, and waiting

### Locators: prefer what the user sees

Use the first option that works:

| Priority | Locator | Example |
| --- | --- | --- |
| 1 | Role and name | `page.getByRole('button', { name: 'Google Search' })` |
| 2 | Label | `page.getByLabel('Email')` |
| 3 | Placeholder or text | `page.getByPlaceholder('Name')`, `page.getByText('Welcome')` |
| 4 | Test ID | `page.getByTestId('checkout')` |
| 5 | CSS | `page.locator('textarea[name="q"]')` |
| 6 | XPath | Last resort; breaks when the layout changes |

Google's search box is a good example of why this order matters. It looks like a text input, but its role is `combobox` and its tag is `textarea`. `getByRole('combobox', { name: 'Search' })` describes what it is to the user, while a selector such as `.gLFyf` is a generated class name that could change at any time.

Narrow a locator by chaining or filtering:

```ts
page.getByRole('list').getByRole('link', { name: 'Docs' });
page.getByRole('listitem').filter({ hasText: 'Playwright' });
```

### Strict mode

If a locator matches several elements, an action on it throws an error instead of guessing. That error is useful, so make the locator more specific. Only use `.first()` when any match is genuinely acceptable.

### Assertions: use web-first `expect`

`await expect(locator)` retries until the condition holds or the timeout expires (5 seconds by default). Comparing a value you read once does not retry:

```ts
await expect(page).toHaveTitle('Google');            // retries
expect(await page.title()).toBe('Google');           // checks once, so it can flake

await expect(button).toBeVisible();                  // retries
expect(await button.isVisible()).toBe(true);         // checks once, so it can flake
```

### Waiting: usually nothing to add

Actions such as `click` and `fill` wait automatically until the element is ready: visible, stable, enabled, and so on, depending on the action. Actions have no timeout of their own by default; the test timeout (30 seconds) bounds them. If you need to wait for something, wait for the outcome:

```ts
await page.waitForTimeout(3000);                                            // avoid: slow, and still flaky
await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible(); // wait for the outcome

const response = page.waitForResponse('**/api/orders');                     // wait for a specific request
await page.getByRole('button', { name: 'Save' }).click();
expect((await response).ok()).toBe(true);
```

Start `waitForResponse` before the click, and await it after, so the response can't arrive before you start listening.

## 6. Best practices

| Do | Avoid | Why |
| --- | --- | --- |
| Give each test a new context | Sharing a context or page across tests | Leftover cookies and state make failures depend on test order |
| Share one browser per worker | Launching a browser for each test | Launching is far slower than creating a context; the built-in fixtures already share it |
| Use role and label locators | Generated classes, long XPath | User-facing locators survive refactors |
| Use `await expect(locator)...` | `expect(await locator.isVisible())` | Retries remove most timing flakes |
| Wait for an outcome | `page.waitForTimeout`, `setTimeout` sleeps | Fixed sleeps are slow and still race |
| Mock third-party services | Depending on them in tests | You control the data and avoid outages |
| Set up state through an API or `storageState` | Clicking through login in each test | Faster, and the login page only needs its own tests |
| Test one behaviour per test | Long end-to-end scripts | A failure points straight at the problem |
| Keep assertions in tests | Assertions inside page objects | Page objects stay reusable across scenarios |
| Record traces on failure | Debugging from logs alone | A trace shows the DOM, network, and timing at each step |
| Keep artifacts out of git | Committing traces or state files | Both can contain cookies, tokens, and typed passwords |

Avoid `waitUntil: 'networkidle'` as well. Pages that poll or stream may never go idle, and it's discouraged in Playwright's docs.

## 7. Practice exercises on Google

Put each solution into `practice/google.spec.ts`, starting with these imports:

```ts
import type { Route } from '@playwright/test';
import { expect, test } from './fixtures.js';
import { GooglePage } from './googlePage.js';
```

Run them with:

```powershell
npx playwright test -c practice google                 # all
npx playwright test -c practice -g suggestions         # by title
npx playwright test -c practice google --headed        # watch it run
npx playwright test -c practice google --workers=2     # two workers
```

Playwright runs the tests in one file in order, in one worker, unless the config sets `fullyParallel: true`. With only `google.spec.ts`, `--workers=2` still uses a single worker.

Try each one before opening the solution.

### Exercise 1: Your first fixture-based test

Using only the `page` fixture, open Google and check the title.

*Teaches: fixture injection, `expect` on a page.*

<details><summary>Solution</summary>

```ts
test('homepage title', async ({ page }) => {
  await page.goto('https://www.google.com/?hl=en');
  await expect(page).toHaveTitle('Google');
});
```

</details>

### Exercise 2: Fill and clear the search box

Using the `google` fixture, write two tests: one types into the search box and checks its value, the other clears it and checks that it's empty.

*Teaches: fixture chains, value assertions.*

<details><summary>Solution</summary>

```ts
test('search box accepts text', async ({ google }) => {
  await expect(google.searchBox).toBeVisible();
  await google.searchBox.fill('playwright');
  await expect(google.searchBox).toHaveValue('playwright');
});

test('search box clears', async ({ google }) => {
  await google.searchBox.fill('playwright');
  await google.searchBox.clear();
  await expect(google.searchBox).toBeEmpty();
});
```

</details>

### Exercise 3: Links and navigation

Check that Gmail, Images, About, Privacy, and Terms are all visible with one data-driven loop. Then click Privacy and check the URL.

*Teaches: data-driven tests, navigation, regex URL matching.*

<details><summary>Solution</summary>

```ts
for (const name of ['Gmail', 'Images', 'About', 'Privacy', 'Terms']) {
  test(`homepage link ${name} is visible`, async ({ google }) => {
    await expect(google.page.getByRole('link', { name })).toBeVisible();
  });
}

test('privacy link navigates', async ({ google }) => {
  await google.privacyLink.click();
  await expect(google.page).toHaveURL(/policies\.google\.com\/privacy/);
});
```

</details>

### Exercise 4: Autocomplete

Type "playwright" one key at a time and check that the first suggestion appears and contains that word. Suggestions load asynchronously, so this is where `expect`'s retries earn their keep.

*Teaches: asynchronous UI, `pressSequentially` versus `fill`.*

<details><summary>Solution</summary>

```ts
test('suggestions appear', async ({ google }) => {
  await google.searchBox.pressSequentially('playwright');
  await expect(google.suggestions.first()).toBeVisible();
  await expect(google.suggestions.first()).toContainText('playwright', { ignoreCase: true });
});
```

</details>

### Exercise 5: Mock the search results

Run a search without sending it to Google. Intercept the request, return your own HTML, then check both the page and the query that was sent.

The regex matches `google.com/search?` but not the autocomplete endpoint at `/complete/search`. A loose glob such as `**/search*` would catch both.

*Teaches: `page.route`, `route.fulfill`, fixtures that capture data.*

<details><summary>Solution</summary>

```ts
const RESULTS_HTML = `
<title>Mocked results</title>
<main>
  <h1>Results</h1>
  <a href="https://playwright.dev/docs/intro"><h3>Playwright Test</h3></a>
  <a href="https://www.typescriptlang.org/docs/"><h3>TypeScript documentation</h3></a>
</main>
`;

const withMock = test.extend<{ mockResults: string[] }>({
  mockResults: async ({ page }, use) => {
    const urls: string[] = [];
    await page.route(/google\.com\/search\?/, (route: Route) => {
      urls.push(route.request().url());
      return route.fulfill({ contentType: 'text/html', body: RESULTS_HTML });
    });
    await use(urls);
  },
});

withMock('search sends the query', async ({ google, mockResults }) => {
  await google.search('playwright typescript');

  await expect(google.page.getByRole('heading', { level: 3 })).toHaveCount(2);
  await expect(google.page.getByRole('link', { name: 'Playwright Test' })).toBeVisible();
  expect(mockResults[0]).toContain('q=playwright+typescript');
});
```

</details>

### Exercise 6: A factory fixture

Write a `searchWith` fixture that takes a list of result titles and mocks a page containing them. Use it to test zero, one, and three results.

*Teaches: factory fixtures, edge cases that are impossible to set up on the real site.*

<details><summary>Solution</summary>

```ts
const withFactory = test.extend<{ searchWith: (titles: string[]) => Promise<GooglePage> }>({
  searchWith: async ({ page }, use) => {
    await use(async (titles) => {
      const items = titles.map((title) => `<h3>${title}</h3>`).join('');
      await page.route(/google\.com\/search\?/, (route) =>
        route.fulfill({ contentType: 'text/html', body: items || '<p>No results</p>' }),
      );
      return new GooglePage(page).open();
    });
  },
});

const RESULT_CASES = [
  { id: 'empty', titles: [], expected: 0 },
  { id: 'single', titles: ['One'], expected: 1 },
  { id: 'many', titles: ['One', 'Two', 'Three'], expected: 3 },
];

for (const { id, titles, expected } of RESULT_CASES) {
  withFactory(`result count: ${id}`, async ({ searchWith }) => {
    const google = await searchWith(titles);
    await google.search('anything');
    await expect(google.page.getByRole('heading', { level: 3 })).toHaveCount(expected);
  });
}
```

</details>

### Exercise 7: Block resources

Abort every image request, then check that the search box still works. Run with `--headed` to see the page without its logo.

*Teaches: `route.abort`, testing degraded conditions.*

<details><summary>Solution</summary>

```ts
test('blocked images do not break the search box', async ({ page }) => {
  await page.route('**/*.{png,jpg,jpeg,gif,webp,svg}', (route) => route.abort());
  const google = await new GooglePage(page).open();
  await expect(google.searchBox).toBeEditable();
});
```

</details>

### Exercise 8: Isolation and saved state

Prove two things: a new context starts with no cookies, and `storageState` can restore them. In a real project, this is how you log in once and reuse the session. Here a fake cookie stands in for a login.

*Teaches: context isolation, `storageState`, `testInfo.outputPath()`.*

<details><summary>Solution</summary>

```ts
test('contexts are isolated', async ({ browser }, testInfo) => {
  const stateFile = testInfo.outputPath('state.json');
  const cookie = { name: 'practice', value: '1', url: 'https://www.google.com' };

  const first = await browser.newContext();
  await first.addCookies([cookie]);
  await first.storageState({ path: stateFile });
  await first.close();

  const clean = await browser.newContext();
  const restored = await browser.newContext({ storageState: stateFile });
  try {
    expect(await clean.cookies()).toEqual([]);
    expect((await restored.cookies())[0]?.name).toBe('practice');
  } finally {
    await clean.close();
    await restored.close();
  }
});
```

</details>

### Exercise 9: Debug a failure with a trace

Add this failing test on purpose, run it, then open the trace it saves. Step through the timeline and find the actual value of the search box.

```ts
test('deliberate failure', async ({ google }) => {
  await expect(google.searchBox).toHaveValue('wrong', { timeout: 1_000 });
});
```

```powershell
npx playwright test -c practice -g "deliberate failure"
npx playwright show-trace test-results/practice/google-deliberate-failure/trace.zip
```

The failure output prints the trace path, and the error's call log already shows the answer: `unexpected value ""`. Delete the test when you're done.

### Challenges (no solutions)

1. Add a `firefox` project to `practice/playwright.config.ts` (`{ name: 'firefox', use: devices['Desktop Firefox'] }`), install the browser, and run the suite with `--project firefox`.
2. Use `page.waitForRequest` to assert that typing in the search box sends a request to `/complete/search`.
3. Run `npx playwright codegen https://www.google.com`, click around, and improve the generated test using this guide's best practices.
4. Add an auto fixture to `google.spec.ts` that fails any test where the page throws an uncaught error, using `page.on('pageerror', ...)`. Decide whether Google's own errors should count.

## 8. Debugging

| Tool | Command | Use it to |
| --- | --- | --- |
| Visible browser | `npx playwright test -c practice --headed` | Watch the test |
| UI mode | `npx playwright test -c practice --ui` | Run, filter, and time-travel through tests in one window |
| Inspector | `npx playwright test -c practice -g title --debug` | Step through actions and try locators |
| Pause in code | `await page.pause()` | Stop at one exact point; requires `--headed` or `--debug` |
| Codegen | `npx playwright codegen https://www.google.com` | Find a good locator by clicking the element |
| Trace viewer | `npx playwright show-trace <file>.zip` | Replay a failure, including CI failures |
| HTML report | Run with `--reporter=html`, then `npx playwright show-report` | Browse results, fixture steps, errors, attachments, and traces of that run |

`--debug` sets `PWDEBUG=1` for that run only. If you set `$env:PWDEBUG=1` yourself, it stays set for the rest of that PowerShell session; clear it with `Remove-Item Env:PWDEBUG`.

## 9. How this maps to Cellenium

| Cellenium | Plain Playwright | Worth knowing |
| --- | --- | --- |
| `engine` fixture (`src/fixtures.ts`) | Section 4.4, option fixtures | `test.use({ screenName })` selects `locators/<Screen>.yaml`; the engine wraps the built-in `page`, so it reuses the worker's browser |
| `BrowserManager` (`src/engine/browserManager.ts`) | `browser`, `context`, and `page` fixtures | For scripts outside Playwright Test. Each `launch()` starts its own browser, so don't use it inside tests |
| `getElement` (`src/engine/pageEngine.ts`) | Page object locators | Waits for `attached`, not `visible`; the action you call next does its own waiting |
| `LOCATOR_MAP` (`src/locators/locators.ts`) | Section 5 | Every strategy applies `.first()`, so a selector that matches too many elements won't throw a strict mode error. There is no role strategy, the first choice in Section 5 |

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `Executable doesn't exist` | Browser not installed | `npx playwright install chromium` |
| `strict mode violation` | Locator matches several elements | Make the locator more specific |
| `Timeout ... waiting for locator` | Wrong locator, or a dialog is covering the page | Open a trace or use the inspector |
| URL contains `/sorry/` | Google's bot detection | Mock the search; wait if it hits the homepage |
| `Test has unknown parameter "google"` | The spec imports `test` from `@playwright/test` instead of your fixtures module | `import { expect, test } from './fixtures.js'` |
| `worker fixture "x" cannot depend on a test fixture "y"` | A worker-scoped fixture requests a test-scoped one | Make the dependency worker-scoped, or the fixture test-scoped |
| `No tests found` | The repo's root config was used, or the filter matches nothing | Pass `-c practice`, and check the file or `-g` filter |
| `Cannot find module './googlePage.js'` | The file isn't in `practice/`, or the name differs | Keep the files beside each other; the `.js` suffix is correct for a `.ts` file |
| Works alone, fails in a full run | Tests are sharing state | Check for module-level variables and worker fixtures; each test needs its own context |

## Further reading

- [Playwright Test docs](https://playwright.dev/docs/intro)
- [Locators](https://playwright.dev/docs/locators) and [auto-waiting](https://playwright.dev/docs/actionability)
- [Playwright best practices](https://playwright.dev/docs/best-practices)
- [Network mocking](https://playwright.dev/docs/mock)
- [Trace viewer](https://playwright.dev/docs/trace-viewer)
- [Fixtures](https://playwright.dev/docs/test-fixtures)
