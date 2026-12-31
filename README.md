# Cellenium Playwright

Cellenium Playwright is an experimental TypeScript browser-automation toolkit built on [Playwright Test](https://playwright.dev/). The repository holds three parts:

| Part | What it is |
|---|---|
| [**cellenium library**](#cellenium-library) | A YAML Page Object Model, a `PageEngine` and an `engine` fixture that resolve element names through it, a structured logger for the HTML report, OpenAI vision and tool-calling agent helpers, a LangGraph QA vision chain (vision agent, eval agent, final answer agent), and a `cellenium` CLI |
| [**SauceDemo test suite**](#saucedemo-test-suite) | A complete Playwright Test project against https://www.saucedemo.com: functional, security, visual, API, known-defect and AI vision (bini) tests |
| [**TestFlow Claude Code skills**](#testflow-claude-code-skills) | `/cellenium:*` commands that turn product requirements or a test plan into traceable tests, validated locators, execution evidence and a quality verdict |

> **Status:** active development (version 0.5.0). The browser, locator and logging layers are usable. Configuration (`.env`, `locators/`) is read from your project's working directory.

## Requirements

- Node.js 22 or later
- A Playwright-supported browser (`npx playwright install chromium firefox`)
- An OpenAI model and API key, only for the vision and agent helpers and the bini tests

## Quick start

```sh
git clone https://github.com/MedviJenka/cellenium-playwright-ts.git
cd cellenium-playwright-ts
npm ci                                    # also builds dist/ through the prepare script
npx playwright install chromium firefox   # add --with-deps on Debian/Ubuntu CI runners
cp .env.example .env                      # optional: every variable has a default
npm run test:unit                         # library unit tests: no browser, no network
npm test                                  # SauceDemo functional, security and API tests
```

---

## cellenium library

### Set up a project

In the project where you use cellenium, run:

```sh
npx cellenium init     # writes a .env template, adds .env to .gitignore, installs Chromium and the Claude Code commands
npx cellenium claude   # (re)installs the /cellenium:* Claude Code commands and skills into .claude/
npx cellenium doctor   # checks settings, validates every locators/*.yaml file, and checks that Chromium launches
```

| Option | Effect |
|---|---|
| `init --with-deps` | Also installs Chromium's system libraries (Linux/CI) |
| `init --skip-browser` / `doctor --skip-browser` | Skip the Chromium install or launch check |
| `init --skip-claude` | Do not install the Claude Code commands |
| `init --force` | Overwrite an existing `.env` |
| `claude --global` | Install the commands into `~/.claude` instead of `./.claude` |
| `claude --force` | Replace locally modified command files (they are kept by default) |

`cellenium doctor` exits non-zero when a check fails, so it can gate CI. `cellenium --help` lists every command and option.

### Configuration

The library reads these settings from `.env` in the working directory or from environment variables. Environment variables win, and empty values count as unset:

```dotenv
APP_ENV=dev                      # free-form environment name, available as getConfig().APP_ENV
LOCATORS_DIR=locators            # directory of <Screen>.yaml files
SCREENSHOTS_DIR=data/screenshots # where engine.getScreenshot() saves images
TEST_HEADLESS=true
LOG_LEVEL=info                   # debug | info | warning | error | fatal
OPENAI_MODEL=openai/gpt-5.5      # only for the vision and agent helpers; an "openai/" prefix is dropped
OPENAI_API_KEY=
```

`getConfig()` returns the loaded settings; `loadSettings({ cwd, env })` loads them from another directory or environment. Never commit `.env`.

### YAML Page Object Model

You create the `locators/` folder in your own project. This repository does not ship one, because the SauceDemo suite keeps its locators in TypeScript page objects (`src/pages`, `src/components`). The folder name is set by `LOCATORS_DIR`.

Each screen has one file, `locators/<Screen>.yaml`, that maps element names to locators:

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

Rules:

- The file name must match the screen name exactly, including case, and end in `.yaml`. This is checked on every OS, so a `login.yaml` for screen `Login` fails on Windows too, not only on Linux CI.
- Each strategy resolves to the first match, so duplicate matches do not trip Playwright's strict mode.
- Each file is validated with Zod and read once per worker process (`clearLocatorCache()` resets it).
- A missing file, invalid YAML (including duplicate keys and custom tags), an unknown strategy, or a missing element name throws an error that names the screen and element.

### Writing tests

Import `test` and `expect` from `cellenium/fixtures`, and pick the screen with `test.use`:

```ts
import { expect, test } from 'cellenium/fixtures';

test.use({ screenName: 'PlaywrightHome' });

test('Get started opens the installation docs', async ({ engine, log }) => {
  await engine.getWeb('https://playwright.dev/');
  await (await engine.getElement('get_started')).click();

  engine.screen = 'PlaywrightDocs'; // switch screens after a navigation
  await log.step('check the docs title', async () => {
    await expect(await engine.getElement('title')).toHaveText('Installation');
  });
});
```

The fixture option is called `screenName` because Playwright already has a `screen` option for the emulated screen size.

### Logging

The `log` fixture, and any `new Logger('name')`, writes structured lines that show up in the HTML report:

- `log.step(title, body)` becomes a real report step: nested, timed, and marked failed on error.
- Every line is collected per test and attached as `execution-log`, for passing tests too.
- Warnings, errors and fatals are also added as test annotations.
- Values under sensitive keys (`password`, `token`, `apiKey`, `cookie`, ...) are redacted.

Outside a running test the logger only writes to the console. To add it to your own `test`, use `base.extend(loggerFixtures)`.

### Scripts outside Playwright Test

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

### AI helpers

All four use `OPENAI_MODEL` and `OPENAI_API_KEY`, or a `client` and `model` you pass. The OpenAI SDK and LangGraph are only loaded when one of them runs.

| Function | Use |
|---|---|
| `analyzeImages({ schema, schemaName, instructions, prompt, images, referenceImages? })` | Ask a vision model about images; the answer is validated against your strict Zod object |
| `runVisionAgent(prompt, images, client?, referenceImages?)` | `analyzeImages` with the built-in `VisionSchema` |
| `runAgent({ schema, instructions, prompt, tools, maxSteps?, onStep? })` | Tool-calling loop: the model calls tools made with `defineTool` until it returns a final answer that matches `schema`. Throws `AgentStepLimitError` after `maxSteps` (default 10) |
| `runQaChain({ screenshots, prompt?, references?, context?, maxAttempts?, models? })` | QA vision chain: vision agent, then eval agent (sends rejected findings back with feedback, up to `maxAttempts`, default 2), then final answer agent. Returns `{ answer, findings, review, approved, attempts }`, where `answer` matches `QaAnswerSchema`. `screenshots` also takes the Buffer from `page.screenshot()`. `models` sets a model per agent: `{ vision?, eval?, final? }` |

Images are file paths or `data:image/...` URIs. Reference images are sent first and labelled REFERENCE.

---

## SauceDemo test suite

A Playwright Test project in TypeScript against https://www.saucedemo.com. It covers login, the catalog and cart, the full checkout, security checks, visual comparison, an API suite, and regression tests for the site's known defects.

### Run

| Command | Runs |
|---|---|
| `npm test` | Functional and security tests on Chromium and Firefox, plus the API tests |
| `npm run test:chromium` / `npm run test:firefox` | One browser only |
| `npm run test:security` | Security specs only, on both browsers |
| `npm run test:api` | API tests against jsonplaceholder.typicode.com, with the `request` fixture |
| `npm run test:visual` | `toHaveScreenshot` comparison of the inventory page (`test:visual:update` rewrites the baselines) |
| `npm run test:regression` | Known defects (`problem_user`, `visual_user`, security). These fail by design |
| `npm run test:bini` | AI vision checks. Skipped unless `OPENAI_MODEL` and `OPENAI_API_KEY` are set |
| `npm run test:all` | Every project, including unit, regression and bini |
| `npm run test:ui` / `test:headed` / `test:debug` | Playwright UI mode, watch a run, or step through it |
| `npm run report` | Open the HTML report. Failed tests keep a trace, a screenshot and a video |

To run against another environment, such as staging, set `BASE_URL` in `.env` and change the accounts if they differ. `.env.example` lists every variable: target URLs, accounts, timeouts in seconds, `SCREENSHOT=on` to keep a screenshot of every test, and the bini settings.

### What is covered

| Area | Spec | Checks |
|---|---|---|
| Login | `tests/authentication/login.spec.ts` | `standard_user` logs in. Data-driven failures (locked-out user, wrong password, empty fields, unknown user) show the exact error message |
| Sorting | `tests/inventory/sorting.spec.ts` | Price (low to high) really orders the displayed prices |
| Product images | `tests/inventory/productImages.spec.ts` | Control for BUG-001 and BUG-007: `standard_user`, `performance_glitch_user` and `error_user` see a real photo on every card |
| Cart | `tests/cart/cart.spec.ts` | Add 2 products, check the badge, remove 1, check again |
| Checkout | `tests/checkout/checkout.spec.ts` | Full purchase to "Thank you for your order!". Item total equals the sum of the chosen prices, and the total equals item total plus 8 % tax |
| Security | `tests/security/` | Route guards on every inner page, logout ends the session, XSS input is shown as text, usernames are case-sensitive |
| Visual | `tests/visual/` | Inventory page against a baseline per browser and OS |
| API | `tests/api/posts.spec.ts` | GET, filter, POST and 404 on jsonplaceholder |
| Known defects | `tests/regression/` | Every bug in [BUGS.md](BUGS.md), asserted as the correct behaviour |
| AI vision | `tests/vision/`, `tests/regression/*.bini.spec.ts` | bini checks product photos and compares them with approved images |

### bini: AI QA helper

`src/ai/bini/` is an app-agnostic layer over the QA vision chain in `src/ai/` (LangGraph). A **vision agent** reads the screenshot. An **eval agent** checks those findings against the same screenshot and the optional prompt; when it rejects them, it sends them back with feedback, up to `maxAttempts`. A **final answer agent** then writes the answer from the reviewed findings only. A test asks for the `bini` fixture (from `src/fixtures/test.fixture.ts`), which skips the test when no model or key is configured.

| Method | Does |
|---|---|
| `bini.run(target, prompt?, { context?, name?, maxAttempts? })` | Screenshots a `Page` or `Locator` and answers the prompt. Without a prompt, a general defect review |
| `bini.compare(target, referenceImage, prompt?, options?)` | Compares the target with an approved image. Catches a valid but wrong photo that a DOM assertion accepts |

Both return `{ answer, findings, review, approved, attempts }`. `answer` always has the same shape: `verdict` (`pass` / `fail` / `inconclusive`), `answer`, `confidence`, `observations` and `issues` (each with `severity`, `description`, `location`). Its confidence never exceeds the evaluator's accuracy score, and when the evaluator never approved the findings the verdict is `inconclusive`. Outside Playwright, call `runQaChain({ screenshots, prompt?, references? })` from `cellenium`.

```ts
const { answer } = await bini.run(inventoryPage.productCard('Sauce Labs Backpack').root, 'shows a backpack photo, not a placeholder');
expect(answer.verdict, answer.answer).toBe('pass');
```

Every screenshot, reference image and chain result is saved in the test's output folder and attached to the report, for passing tests too. App knowledge (what a product card is, which photo is right) stays in `src/data/products.ts` and the specs. A bini answer is the model's claim: where possible, the spec confirms it in the DOM.

### Structure

```text
src/pages/            One page object per page: locators (getByRole / getByTestId, not YAML) and user actions, no assertions
src/components/       HeaderComponent and ProductCardComponent, shared by several pages
src/fixtures/         auth.fixture.ts (storageState per role), test.fixture.ts (page objects, bini)
src/data/             Users, login scenarios, products, checkout data, security payloads, env defaults
src/models/           Product, Customer, Credentials
src/utils/            Integer-cent price helpers, known-defect annotations
src/ai/bini/          bini: run() and compare() over the QA vision chain, with report attachments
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

### What I would improve with more time

- Commit Linux visual baselines, so the visual job runs on CI: run the workflow manually with `update_snapshots`, then commit the PNGs from the artifact. Only Windows baselines are committed now.
- Add WebKit to the browser projects.
- Add an accessibility check (axe) for the main pages.
- Prepare the cart through `localStorage` in a fixture, so the checkout test spends its time on checkout only.
- Track flaky tests across runs, not only per run.

---

## TestFlow Claude Code skills

TestFlow splits Playwright Test creation into focused stages:

```text
PRD → test specification → UI locators → test writer → executor → evaluator
```

| Order | Skill | Purpose |
|---:|---|---|
| Optional | `web` | Explore a live application in a real browser and produce reproducible bug evidence (report only; it does not change application code) |
| 1 | `prd-reader` | Extract explicit, derived, and unknown test requirements from the PRD |
| 2 | `test-spec` | Design traceable test cases, boundaries, fixtures, and execution prerequisites |
| 3 | `locator-writer` | For UI cases, validate stable Playwright selectors and write them to page-object classes or `locators/<Screen>.yaml` |
| 4 | `writer` | Implement deterministic, behavior-focused Playwright Test tests in TypeScript |
| 5 | `executor` | List tests, run targeted and related tests, and classify failures |
| 6 | `evaluator` | Evaluate traceability, regression sensitivity, coverage quality, and execution evidence |

`artifact` runs the complete pipeline and repeats only the affected downstream stages when evaluation finds a defect.

Run Claude Code from the repository and invoke the pipeline or one stage, for example `/cellenium:artifact`, `/cellenium:web` or `/cellenium:writer`. The skills are manual-only. The locator writer previews changes before it replaces existing locator entries, verifies selectors against the live UI, and validates the files with `cellenium doctor`.

### takeoff

`/cellenium:takeoff` does everything in one command, from a PRD or from an existing test plan:

```text
PRD       → explore the live site and find bugs → write the test plan → locators → tests → execute → evaluate → report
Test plan → run the plan by hand and find bugs  → adopt the plan      → locators → tests → execute → evaluate → report
```

```text
/cellenium:takeoff docs/prd/checkout.md https://staging.example.com
/cellenium:takeoff docs/test-plans/checkout.xlsx --plan https://staging.example.com
```

- The source type is detected automatically; `--prd` or `--plan` overrides it.
- With a test plan, every case becomes one automated test named after its original ID (for example `TC-12`). Cases whose steps no longer match the product are reported as plan defects, and gaps are listed as proposed additions instead of being added silently.
- It opens a real browser through the Playwright MCP server in `.mcp.json` (approve it when Claude Code asks), and falls back to Browser MCP or plain Playwright scripts.
- Verified bugs go into `BUGS.md` with a regression test each.
- Every run writes `requirements.md`, `exploration.md`, `test-plan.md` and `report.md` to `docs/takeoff/<date>-<feature>/`, and screenshots to `docs/evidence/takeoff/`.

### plan

`/cellenium:plan <feature>` writes an implementation plan as one interactive HTML page in `.plans/` instead of a `plan.md`. The page is a three-level tree (outcome → how it works → where in code) of claims you can disagree with. Each claim has a visual (screen mockup, code snippet, flow, or table), and open questions appear as inline decisions with a recommended option. The text is in Simplified Technical English. Mark claims, answer decisions, click **Respond**, and paste the copied text back into Claude. Claude treats it as feedback, writes the next revision, and implements only after you approve.

### Checklist skills

`.claude/skills/checklist/` holds separate checklist skills: `before-startup` (system ready to build tests), `cruising` (everything in place, critical errors and potential bugs), `landing` (final production readiness), and the standalone `fordec` emergency decision skill. `node .claude/bin/checklist.js` installs them into a project (`--global` for `~/.claude`). That installer is CommonJS; `.claude/package.json` keeps it CommonJS under the root `"type": "module"`.

---

## Development

```sh
npm run test:unit        # library unit tests: no browser, no network
npm run typecheck
npm run lint             # lint:fix to fix
npm run format:check     # format to rewrite
npm run build            # compile the library to dist/
```

`tests/unit/` covers the library with fake pages and temporary directories: locator loading and resolution, the page engine, settings, the logger, the CLI, the vision and agent helpers, and the QA vision chain (`qaChain.spec.ts`, with a scripted fake OpenAI client). ESLint and Prettier cover the SauceDemo suite, bini and the QA vision chain (`src/ai/`).

### CI

| Workflow | Trigger | Does |
|---|---|---|
| `tests.yml` | Push and pull request on `main`, `integration`, `feature/*`, `fix/*`, `hotfix/*` | Typecheck and library unit tests on Node 22, 24 and 26; uploads `playwright-report-node<version>` |
| `playwright.yml` | Push to `main`, pull request, manual | Typecheck, lint, format check and API tests; then Chromium and Firefox in parallel; visual comparison when Linux baselines exist; known defects (reported, not blocking); one merged HTML report with a pass, fail and flaky summary |
| `regression.yml` | Daily at 04:00 UTC | API, Chromium and Firefox, then the regression and bini suites, merged into one report |

Run `playwright.yml` manually with `update_snapshots` to generate Linux visual baselines as an artifact.

## Project layout

```text
src/settings.ts                  Environment-backed runtime configuration
src/locators/                    YAML loading, validation, and Playwright locator resolution
src/engine/                      PageEngine and BrowserManager
src/fixtures.ts                  `engine` and `log` fixtures (exported as cellenium/fixtures)
src/logger.ts                    Structured logger and report attachments
src/vision.ts, src/agent.ts      OpenAI vision helper and tool-calling agent
src/ai/                          QA vision chain: agents/, schemas/, chain.ts, bini/ (LangGraph)
src/cli.ts, src/bin.ts           `cellenium` command line and its executable entry
src/index.ts                     Public library exports
templates/env.template           .env written by `cellenium init`
src/pages/, src/components/      SauceDemo page objects and shared components
src/fixtures/, src/data/         SauceDemo fixtures and test data
src/ai/bini/                     bini AI QA helper (run, compare)
tests/unit/                      Library unit tests (no browser)
tests/<area>/                    SauceDemo specs: authentication, inventory, cart, checkout, security, visual, api
tests/regression/, tests/vision/ Known-defect and AI vision suites
.claude/skills/, .claude/commands/  TestFlow and checklist skills and their slash commands
.github/                         CI workflows and the shared setup action
docs/PLAYWRIGHT_GUIDE.md         Hands-on Playwright Test guide with Google practice exercises
docs/evidence/                   Screenshots and traces behind BUGS.md
BUGS.md                          Every SauceDemo defect found, with steps and evidence
PLAN.md                          Design plan of the SauceDemo suite
playwright.config.ts             Test projects, reporters, and browser options
```

## Known limitations

- The SauceDemo suites depend on a live third-party site and are not hermetic.
- Visual baselines are committed for Windows only, so the visual job is skipped on Linux CI.
- A bini run makes at least three model calls (vision, eval, final), and two more for each retry after a rejected review.
- In a OneDrive folder with Files On-Demand, Playwright does not find spec files that are cloud placeholders. Mark the repository folder **Always keep on this device**, or clone it outside OneDrive.
- The vision and agent helpers and the QA vision chain are covered by offline unit tests. Only the bini suites call the OpenAI API, and only when a key is configured.

## License

Licensed under the [ISC License](LICENSE). Copyright © 2026 Jenia Petrusenko.
