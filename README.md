# Cellenium Playwright

Cellenium Playwright is an experimental TypeScript browser-automation toolkit built on [Playwright Test](https://playwright.dev/). It provides a YAML Page Object Model (POM), a `PageEngine` that resolves element names through it, a Playwright Test `engine` fixture, screenshot capture, and a structured vision helper backed by an OpenAI model.

The repository also contains **TestFlow**, a set of Claude Code skills that turns product requirements and technical specifications into traceable tests, validated UI locators, execution evidence, and a test-quality verdict.

The repository also holds a **SauceDemo test suite**: a complete Playwright Test project against https://www.saucedemo.com. See [SauceDemo test suite](#saucedemo-test-suite).

> **Status:** active development. The browser and locator layers are usable. Configuration (`.env`, `locators/`) is read from your project's working directory.

## Features

- Playwright Test with an `engine` fixture: `test.use({ screenName: 'Login' })` selects `locators/Login.yaml`.
- Page Object Model data in one YAML file per screen, validated with Zod when first read.
- Locator strategies for name, XPath, ID, CSS, class name, link text, tag name, and test ID.
- `BrowserManager` for scripts that run outside Playwright Test.
- `runVisionAgent` for structured image analysis with an OpenAI vision model.
- A `cellenium` CLI that scaffolds a project and checks its configuration.

## Requirements

- Node.js 22 or later
- A Playwright-supported browser (`npx playwright install chromium`)
- An OpenAI model and API key, only when you use `runVisionAgent`

## Quick start

```sh
git clone https://github.com/MedviJenka/cellenium-playwright-ts.git
cd cellenium-playwright-ts
npm ci
npx playwright install chromium firefox   # add --with-deps on Debian/Ubuntu CI runners
npm run test:unit                         # library unit tests: no browser, no network
npm test                                  # SauceDemo functional, security and API tests
```

## Configuration

In the project where you use cellenium, run:

```sh
npx cellenium init     # writes a .env template, adds .env to .gitignore, installs Chromium and the Claude Code commands
npx cellenium claude   # (re)installs the /cellenium:* Claude Code commands and skills into .claude/
npx cellenium doctor   # checks settings, validates every locators/*.yaml file, and checks that Chromium launches
```

`cellenium init --with-deps` also installs Chromium's system libraries (Linux/CI). `cellenium doctor` exits non-zero when a check fails, so it can gate CI. `cellenium --help` lists every command and option. `cellenium claude --global` installs the commands into `~/.claude`; locally modified files are kept unless you pass `--force`. `cellenium init --skip-claude` skips that step.

Settings are read from `.env` in the working directory or from environment variables (environment variables win; empty values count as unset):

```dotenv
APP_ENV=dev                      # free-form environment name, available as getConfig().APP_ENV
LOCATORS_DIR=locators            # directory of <screen>.yaml files
SCREENSHOTS_DIR=data/screenshots # where engine.getScreenshot() saves images
TEST_HEADLESS=true
OPENAI_MODEL=openai/gpt-5.5      # only for runVisionAgent; an "openai/" prefix is dropped
OPENAI_API_KEY=
```

Never commit `.env`.

## YAML Page Object Model

This is a feature of the cellenium library for projects that install it. You create the `locators/` folder in your own project; this repository does not ship one, because the [SauceDemo test suite](#saucedemo-test-suite) keeps its locators in TypeScript page objects (`src/pages`, `src/components`). The folder name is set by `LOCATORS_DIR` (default `locators`).

Each screen has one file, `locators/<screen>.yaml`, that maps element names to locators:

```yaml
# locators/PlaywrightHome.yaml
hero_title:
  strategy: CSS
  value: h1.hero__title
  comments: main tagline

get_started:
  strategy: LINK_TEXT
  value: Get started
  actions: click
```

| Field | Purpose |
|---|---|
| `strategy` | `NAME`, `XPATH`, `ID`, `CSS`, `CLASS_NAME`, `LINK_TEXT`, `TAG_NAME`, or `TEST_ID` (case-insensitive) |
| `value` | Locator value for that strategy (a string; quotes and backslashes are escaped for you) |
| `actions` | Optional metadata |
| `comments` | Optional notes |

The file name must match the screen name exactly, including case, and end in `.yaml`. This is checked on every OS, so a `login.yaml` for screen `Login` fails on Windows too, not only on Linux CI.

Each strategy resolves to the first match, so duplicate matches do not trip Playwright's strict mode. A screen file is read once per worker process. A missing file, invalid YAML (including duplicate keys and custom tags), an unknown strategy, or a missing element name throws an error that names the screen and element.

## Writing tests

Import `test` and `expect` from the fixtures module, and pick the screen with `test.use`:

```ts
import { expect, test } from 'cellenium/fixtures';

test.use({ screenName: 'PlaywrightHome' });

test('Get started opens the installation docs', async ({ engine }) => {
  await engine.getWeb('https://playwright.dev/');
  await (await engine.getElement('get_started')).click();

  engine.screen = 'PlaywrightDocs'; // switch screens after a navigation
  await expect(await engine.getElement('title')).toHaveText('Installation');
});
```

The fixture option is called `screenName` because Playwright already has a `screen` option for the emulated screen size.

## Scripts outside Playwright Test

```ts
import { BrowserManager } from 'cellenium';

const browser = await BrowserManager.launch({ screen: 'PlaywrightHome', headless: true });
try {
  await browser.engine.getWeb('https://playwright.dev/');
  console.log(await (await browser.engine.getElement('hero_title')).textContent());
  console.log(await browser.engine.getScreenshot('playwright-home'));
} finally {
  await browser.teardown();
}
```

`browser.page` is always the engine's current page, including after `engine.switchToNewTab()`.

## Tests and type checking

```sh
npm run test:unit        # library unit tests: no browser, no network
npm run test:all         # every project, including the known-defect and AI suites
npm run typecheck
npm run lint
npm run report           # open the last HTML report
```

`tests/unit/` covers the library with fake pages and temporary directories: locator loading and resolution, the page engine, settings, the logger, the CLI, and the vision and agent helpers. The SauceDemo commands are in [SauceDemo test suite](#saucedemo-test-suite).

The GitHub Actions workflow in `.github/workflows/tests.yml` installs locked dependencies, type-checks, runs the unit tests on Node 22, 24, and 26, and uploads the HTML report as the `playwright-report-node<version>` artifact.

## SauceDemo test suite

A Playwright Test project in TypeScript against https://www.saucedemo.com. It covers login, the catalog and cart, the full checkout, security checks, visual comparison, an API suite, and regression tests for the site's known defects.

### Install and run

Requires Node.js 22 or later.

```sh
npm ci
npx playwright install chromium firefox   # add --with-deps on Linux CI runners
cp .env.example .env                      # optional: every variable has a default
```

| Command | Runs |
|---|---|
| `npm test` | Functional and security tests on Chromium and Firefox, plus the API tests |
| `npm run test:chromium` / `npm run test:firefox` | One browser only |
| `npm run test:api` | API tests against jsonplaceholder.typicode.com, with the `request` fixture |
| `npm run test:visual` | `toHaveScreenshot` comparison of the inventory page |
| `npm run test:regression` | Known defects (`problem_user`, `visual_user`, security). These fail by design |
| `npm run test:bini` | AI vision checks. Skipped unless `OPENAI_MODEL` and `OPENAI_API_KEY` are set |
| `npm run test:headed` / `npm run test:debug` | Watch a run, or step through it |
| `npm run report` | Open the HTML report. Failed tests keep a trace, a screenshot and a video |

To run against another environment, such as staging, set `BASE_URL` in `.env` and change the accounts if they differ. All variables are listed in `.env.example`.

### What is covered

| Area | Spec | Checks |
|---|---|---|
| Login | `tests/authentication/login.spec.ts` | `standard_user` logs in. Data-driven failures (locked-out user, wrong password, empty fields, unknown user) show the exact error message |
| Sorting | `tests/inventory/sorting.spec.ts` | Price (low to high) really orders the displayed prices |
| Cart | `tests/cart/cart.spec.ts` | Add 2 products, check the badge, remove 1, check again |
| Checkout | `tests/checkout/checkout.spec.ts` | Full purchase to "Thank you for your order!". Item total equals the sum of the chosen prices, and the total equals item total plus 8 % tax |
| Security | `tests/security/` | Route guards on every inner page, logout ends the session, XSS input is shown as text, usernames are case-sensitive |
| Visual | `tests/visual/` | Inventory page against a baseline per browser and OS |
| API | `tests/api/posts.spec.ts` | GET, filter, POST and 404 on jsonplaceholder |
| Known defects | `tests/regression/` | Every bug in [BUGS.md](BUGS.md), asserted as the correct behaviour |

### Structure

```text
src/pages/            One page object per page: locators (getByRole / getByTestId, not YAML) and user actions, no assertions
src/components/       HeaderComponent and ProductCardComponent, shared by several pages
src/fixtures/         auth.fixture.ts (storageState per role), test.fixture.ts (page objects, bini)
src/data/             Users, login scenarios, products, checkout data, security payloads
src/models/           Product, Customer, Credentials
src/utils/            Integer-cent price helpers, known-defect annotations
tests/auth.setup.ts   Logs in once per role and saves the browser state to .auth/ (git-ignored)
```

### Decisions

- **Page objects by composition.** Pages own components; there is no `BasePage`. Assertions stay in the specs, and page objects return locators and data.
- **Stable locators only.** `getByRole` first, then `getByTestId` on SauceDemo's `data-test` attributes. No CSS chains, no XPath, no `waitForTimeout`: web-first assertions and auto-waiting only.
- **Login once, isolate every test.** A setup project saves each role's `storageState` straight after login, with an empty cart. Each test gets a fresh context from it, so nothing leaks between tests and they run fully in parallel.
- **Prices in integer cents.** This avoids floating-point errors in totals.
- **Known defects fail honestly.** Regression tests assert the correct behaviour, live in their own project, and do not block merges (`continue-on-error` in CI). They are not marked `test.fail()`, which would also turn infrastructure errors into passes. A test that turns green means a bug was fixed.
- **One test per bug.** A defect that affects several products is one test with a soft assertion per product, so the report shows each bug once.
- **Retries:** 0 locally, so failures stay visible. 1 on CI, which absorbs network problems on the live site and marks the test as flaky in the report.
- **AI checks are opt-in.** The bini tests call a model, so they run in the daily regression workflow or by hand, not on every pull request.

### CI

`.github/workflows/playwright.yml` runs on every push to `main` and on every pull request:

1. Typecheck, lint, format check and API tests.
2. Chromium and Firefox in parallel, after step 1 passes.
3. Visual comparison, when Linux baselines are committed.
4. Known defects, reported but not blocking.
5. One merged HTML report with a pass, fail and flaky summary.

`.github/workflows/regression.yml` runs everything, including the AI suites, every day at 04:00 UTC.

### What I would improve with more time

- Commit Linux visual baselines, so the visual job runs on CI: run the workflow manually with `update_snapshots`, then commit the PNGs from the artifact.
- Add WebKit to the browser projects.
- Add an accessibility check (axe) for the main pages.
- Prepare the cart through `localStorage` in a fixture, so the checkout test spends its time on checkout only.
- Track flaky tests across runs, not only per run.

## TestFlow Claude Code skills

TestFlow separates Playwright Test creation into focused stages:

```text
PRD → test specification → UI locators → test writer → executor → evaluator
```

| Order | Skill | Purpose |
|---:|---|---|
| Optional | `web` | Explore a live application in a real browser and produce reproducible bug evidence |
| 1 | `prd-reader` | Extract explicit, derived, and unknown test requirements from the PRD |
| 2 | `test-spec` | Design traceable test cases, boundaries, fixtures, and execution prerequisites |
| 3 | `locator-writer` | For UI cases, validate stable Playwright selectors and write them to page-object classes or `locators/<Screen>.yaml` |
| 4 | `writer` | Implement deterministic, behavior-focused Playwright Test tests in TypeScript |
| 5 | `executor` | List tests, run targeted and related tests, and classify failures |
| 6 | `evaluator` | Evaluate traceability, regression sensitivity, coverage quality, and execution evidence |

`artifact` orchestrates the complete pipeline and repeats only the affected downstream stages when evaluation finds a defect.

`takeoff` does everything in one command, starting from a PRD or from an existing test plan:

```text
PRD       → explore the live site and find bugs → write the test plan → locators → tests → execute → evaluate → report
Test plan → run the plan by hand and find bugs  → adopt the plan      → locators → tests → execute → evaluate → report
```

```text
/cellenium:takeoff docs/prd/checkout.md https://staging.example.com
/cellenium:takeoff docs/test-plans/checkout.xlsx --plan https://staging.example.com
```

The source type is detected automatically; `--prd` or `--plan` overrides it. With a test plan, every case becomes one automated test named after its original ID (for example `TC-12`), cases whose steps no longer match the product are reported as plan defects, and gaps are listed as proposed additions instead of being added silently.

It opens a real browser through the Playwright MCP server in `.mcp.json` (approve it when Claude Code asks). When the MCP is not available, it falls back to Browser MCP or to plain Playwright scripts. Verified bugs go into `BUGS.md` with a regression test each. Every run writes `requirements.md`, `exploration.md`, `test-plan.md` and `report.md` to `docs/takeoff/<date>-<feature>/`, and screenshots to `docs/evidence/takeoff/`.

`web` is a report-only exploratory entry point. Verified findings become regression candidates for `test-spec`; it does not modify application code.

Run Claude Code from the repository and invoke either the complete pipeline or an individual stage:

```text
/cellenium:takeoff
/cellenium:web
/cellenium:artifact
/cellenium:prd-reader
/cellenium:test-spec
/cellenium:locator-writer
/cellenium:writer
/cellenium:executor
/cellenium:evaluator
```

The skills are manual-only. The locator writer previews changes before replacing existing locator entries, verifies selectors against the live UI, and validates the files with `cellenium doctor`.

`/cellenium:plan <feature>` writes an implementation plan as one interactive HTML page in `.plans/` instead of a `plan.md`. The page is a three-level tree (outcome → how it works → where in code) of claims you can disagree with. Each claim has a visual (screen mockup, code snippet, flow, or table), and open questions appear as inline decisions with a recommended option. The text is in Simplified Technical English. Mark claims, answer decisions, click **Respond**, and paste the copied text back into Claude. Claude treats it as feedback, writes the next revision, and implements only after you approve.

The separate checklist skills live under `.claude/skills/checklist/`: `before-startup` (system ready to build tests), `cruising` (everything in place, critical errors and potential bugs), `landing` (final production readiness), and the standalone `fordec` emergency decision skill. `node .claude/bin/checklist.js` installs them into a project (`--global` for `~/.claude`). That installer is CommonJS; `.claude/package.json` keeps it CommonJS under the root `"type": "module"`.

## Project layout

```text
.github/workflows/               GitHub Actions CI
.claude/skills/cellenium/        TestFlow skill definitions
.claude/skills/checklist/        Checklist skills (before-startup, cruising, landing, fordec)
.claude/commands/cellenium/      TestFlow slash-command entries
.claude/bin/, .claude/test/      Checklist-skill installer and its node:test suite
docs/PLAYWRIGHT_GUIDE.md         Hands-on Playwright Test guide with Google practice exercises
src/settings.ts                  Environment-backed runtime configuration
src/locators/                    YAML loading, validation, and Playwright locator resolution
src/engine/                      PageEngine and BrowserManager
src/fixtures.ts                  Playwright Test `engine` fixture
src/vision.ts                    OpenAI vision helper
src/cli.ts, src/bin.ts           `cellenium` command line and its executable entry
templates/env.template           .env written by `cellenium init`
tests/unit/                      Unit tests (no browser)
src/pages/, src/components/      SauceDemo page objects and shared components
src/fixtures/, src/data/         SauceDemo fixtures and test data
src/bini/                        bini: AI vision checks built on src/vision.ts
tests/<area>/                    SauceDemo specs: authentication, inventory, cart, checkout, security, visual, api
tests/regression/, tests/vision/ Known-defect and AI vision suites
BUGS.md                          Every SauceDemo defect found, with steps and evidence
playwright.config.ts             Test projects, reporters, and browser options
```

## Known limitations

- The SauceDemo suites depend on a live third-party site and are not hermetic.
- `runVisionAgent` is covered by offline unit tests. Only the bini suites call the OpenAI API, and only when a key is configured.

## License

Licensed under the [ISC License](LICENSE). Copyright © 2026 Jenia Petrusenko.
